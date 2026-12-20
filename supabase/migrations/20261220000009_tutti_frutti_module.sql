-- Migración 009: Módulo Tutti Frutti (¡Basta! / Stop)
-- Tablas, funciones RPC, RLS y grants.
--
-- Flujo:
--   1. Admin/Helper/Superadmin configuran "Secciones" (lista reutilizable).
--   2. Al crear la partida se congela la lista de grupos y se aseguran tokens fijos
--      (un QR por grupo). El primer dispositivo que abre el token lo reclama.
--   3. "Iniciar ronda" crea la ronda en estado 'letter' (ruleta de letras).
--   4. "Detener letra" fija la letra, elige 7 secciones al azar y pasa a
--      'reveal' para mostrar animadamente las secciones a completar.
--   5. "Comenzar ronda" inicia la cuenta regresiva 3-2-1: pasa a 'playing' con
--      starts_at = now() + 3 s y ends_at = starts_at + 120 s. Los campos de
--      respuesta permanecen bloqueados hasta que termina la cuenta regresiva.
--   6. Cada envío de un grupo incrementa finish_count y acelera el temporizador
--      (x2, x4, x8…): recalcula ends_at de pared a la mitad, de modo que el
--      tiempo restante efectivo (escalado por el multiplicador) no salta y
--      solo avanza más rápido.
--   7. "Finalizar ronda" pasa a 'review': el operador puntúa cada respuesta con
--      0, +50 o +100. La proyección muestra el avance en vivo.
--   8. "Publicar resultados de ronda" pasa a 'results' y muestra el podio.
--   9. "Terminar partida" cierra la partida; los totales se muestran en un
--      resumen manual para copiar al marcador general (no escribe en
--      score_movements).

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. Limpieza de definiciones previas (re-aplicación segura)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_tutti_frutti_display_state(UUID);
DROP FUNCTION IF EXISTS public.claim_tutti_frutti_token(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.get_tutti_frutti_player_state(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN);
DROP FUNCTION IF EXISTS public.admin_create_tutti_frutti_match(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_start_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.get_tutti_frutti_admin_state(UUID);
DROP FUNCTION IF EXISTS public.admin_get_tutti_frutti_state(UUID);
DROP FUNCTION IF EXISTS public.admin_ensure_tutti_frutti_tokens(UUID);
DROP FUNCTION IF EXISTS public.admin_start_tutti_frutti_match(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_lock_tutti_frutti_round(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_begin_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_set_tutti_frutti_review_group(UUID, UUID);
DROP FUNCTION IF EXISTS public.admin_finish_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_score_tutti_frutti_answer(UUID, INT);
DROP FUNCTION IF EXISTS public.admin_publish_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_finish_tutti_frutti_match(UUID);
DROP FUNCTION IF EXISTS public.admin_set_tutti_frutti_scene(UUID, TEXT);

-- Habilitar la escena 'tutti_frutti' en el estado de proyección compartido.
ALTER TABLE public.competition_display_state
  DROP CONSTRAINT IF EXISTS competition_display_state_scene_check;
ALTER TABLE public.competition_display_state
  ADD CONSTRAINT competition_display_state_scene_check
  CHECK (scene IN ('scoreboard', 'ceremony', 'tutti_frutti'));

-- ------------------------------------------------------------------------------
-- 1. Secciones configurables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(trim(name)) <= 100),
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (competition_id, name)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_sections_competition_active
  ON public.tutti_frutti_sections(competition_id, is_active, display_order);

-- ------------------------------------------------------------------------------
-- 2. Tokens fijos por grupo (QR)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_group_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE CHECK (length(token) >= 32),
  claimed_device_id TEXT,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (competition_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_competition_group
  ON public.tutti_frutti_group_tokens(competition_id, group_id);
CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_token
  ON public.tutti_frutti_group_tokens(token);

-- ------------------------------------------------------------------------------
-- 3. Partidas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(trim(name)) <= 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_matches_competition_status
  ON public.tutti_frutti_matches(competition_id, status);

-- ------------------------------------------------------------------------------
-- 4. Snapshot de grupos en la partida
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_match_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.tutti_frutti_matches(id) ON DELETE CASCADE,
  group_id UUID NOT NULL,
  group_name TEXT NOT NULL,
  group_color TEXT NOT NULL,
  group_order INT NOT NULL DEFAULT 0,
  UNIQUE (match_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_match_groups_match
  ON public.tutti_frutti_match_groups(match_id, group_order);

-- ------------------------------------------------------------------------------
-- 5. Rondas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.tutti_frutti_matches(id) ON DELETE CASCADE,
  round_number INT NOT NULL,
  letter TEXT NOT NULL CHECK (length(letter) = 1),
  status TEXT NOT NULL DEFAULT 'letter'
    CHECK (status IN ('letter', 'reveal', 'playing', 'review', 'results', 'closed')),
  duration_seconds INT NOT NULL DEFAULT 120 CHECK (duration_seconds > 0),
  started_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  finish_count INT NOT NULL DEFAULT 0 CHECK (finish_count >= 0),
  review_group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (match_id, round_number)
);

-- Actualización idempotente para bases donde la migración 009 ya existía.
ALTER TABLE public.tutti_frutti_rounds
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ;
ALTER TABLE public.tutti_frutti_rounds
  ADD COLUMN IF NOT EXISTS review_group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL;
ALTER TABLE public.tutti_frutti_rounds
  DROP CONSTRAINT IF EXISTS tutti_frutti_rounds_status_check;
ALTER TABLE public.tutti_frutti_rounds
  ADD CONSTRAINT tutti_frutti_rounds_status_check
  CHECK (status IN ('letter', 'reveal', 'playing', 'review', 'results', 'closed'));

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_rounds_match_status
  ON public.tutti_frutti_rounds(match_id, status);

-- ------------------------------------------------------------------------------
-- 6. Secciones elegidas para cada ronda (snapshot)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_round_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.tutti_frutti_rounds(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.tutti_frutti_sections(id) ON DELETE SET NULL,
  section_name TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  UNIQUE (round_id, section_id),
  UNIQUE (round_id, display_order)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_round_sections_round
  ON public.tutti_frutti_round_sections(round_id, display_order);

-- ------------------------------------------------------------------------------
-- 7. Envíos por grupo/ronda
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.tutti_frutti_rounds(id) ON DELETE CASCADE,
  group_id UUID NOT NULL,
  device_id TEXT NOT NULL,
  finish_order INT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (round_id, group_id),
  UNIQUE (round_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_submissions_round
  ON public.tutti_frutti_submissions(round_id, finish_order);

-- ------------------------------------------------------------------------------
-- 8. Respuestas por envío/sección
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.tutti_frutti_submissions(id) ON DELETE CASCADE,
  round_section_id UUID NOT NULL REFERENCES public.tutti_frutti_round_sections(id) ON DELETE CASCADE,
  answer_text TEXT NOT NULL DEFAULT '' CHECK (length(answer_text) <= 200),
  score INT NOT NULL DEFAULT 0 CHECK (score IN (0, 50, 100)),
  scored_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  scored_at TIMESTAMPTZ,
  UNIQUE (submission_id, round_section_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_answers_submission
  ON public.tutti_frutti_answers(submission_id);
CREATE INDEX IF NOT EXISTS idx_tutti_frutti_answers_round_section
  ON public.tutti_frutti_answers(round_section_id);

-- ------------------------------------------------------------------------------
-- 9. RLS y permisos directos (todo el acceso pasa por RPC SECURITY DEFINER)
-- ------------------------------------------------------------------------------
ALTER TABLE public.tutti_frutti_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_group_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_match_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_round_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_answers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tutti_frutti_sections FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_group_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_matches FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_match_groups FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_rounds FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_round_sections FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_submissions FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_answers FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 10. Funciones RPC
-- ------------------------------------------------------------------------------

-- 10.1 Estado completo para el operador (Admin/Helper/Superadmin)
CREATE FUNCTION public.admin_get_tutti_frutti_state(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = p_competition_id
  ORDER BY CASE WHEN m.status = 'active' THEN 0 ELSE 1 END, m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'competitionId', p_competition_id,
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE to_jsonb(v_match) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE to_jsonb(v_round) END,
    'sections', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) ORDER BY s.display_order, s.created_at)
      FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id
    ), '[]'::jsonb),
    'roundSections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'sectionId', rs.section_id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', mg.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'groupOrder', mg.group_order
      ) ORDER BY mg.group_order)
      FROM public.tutti_frutti_match_groups mg
      WHERE mg.match_id = v_match.id
    ), (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'groupId', g.id,
        'groupName', g.name,
        'groupColor', g.color,
        'groupOrder', g.display_order
      ) ORDER BY g.display_order, g.name), '[]'::jsonb)
      FROM public.groups g
      WHERE g.competition_id = p_competition_id AND g.is_active = true
    )),
    'tokens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id,
        'groupId', t.group_id,
        'groupName', g.name,
        'groupColor', g.color,
        'token', t.token,
        'claimedDeviceId', t.claimed_device_id,
        'claimedAt', t.claimed_at
      ) ORDER BY g.display_order, g.name)
      FROM public.tutti_frutti_group_tokens t
      JOIN public.groups g ON g.id = t.group_id
      WHERE t.competition_id = p_competition_id
    ), '[]'::jsonb),
    'submissions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id,
        'roundId', s.round_id,
        'groupId', s.group_id,
        'finishOrder', s.finish_order,
        'submittedAt', s.submitted_at,
        'answers', COALESCE((
          SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
            'id', a.id,
            'answerText', a.answer_text,
            'score', a.score,
            'scoredAt', a.scored_at
          ))
          FROM public.tutti_frutti_answers a
          WHERE a.submission_id = s.id
        ), '{}'::jsonb)
      ) ORDER BY s.finish_order)
      FROM public.tutti_frutti_submissions s
      WHERE s.round_id = v_round.id
    ), '[]'::jsonb),
    'roundScores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'roundId', r.id,
        'roundNumber', r.round_number,
        'letter', r.letter,
        'groupId', mg.group_id,
        'roundScore', COALESCE(sc.total, 0)
      ) ORDER BY r.round_number, mg.group_order)
      FROM public.tutti_frutti_rounds r
      JOIN public.tutti_frutti_match_groups mg ON mg.match_id = r.match_id
      LEFT JOIN LATERAL (
        SELECT SUM(a.score)::INT AS total
        FROM public.tutti_frutti_submissions s
        JOIN public.tutti_frutti_answers a ON a.submission_id = s.id
        WHERE s.round_id = r.id AND s.group_id = mg.group_id
      ) sc ON true
      WHERE r.match_id = v_match.id
        AND r.status IN ('review', 'results', 'closed')
    ), '[]'::jsonb),
    'serverNow', now()
  );
END;
$$;

-- 10.2 Estado público para /display (sin tokens ni datos de dispositivo)
CREATE FUNCTION public.get_tutti_frutti_display_state(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = p_competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'competitionId', p_competition_id,
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE to_jsonb(v_match) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE to_jsonb(v_round) END,
    'sections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'sectionId', rs.section_id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', mg.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'groupOrder', mg.group_order
      ) ORDER BY mg.group_order)
      FROM public.tutti_frutti_match_groups mg
      WHERE mg.match_id = v_match.id
    ), '[]'::jsonb),
    'submissions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', s.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'finishOrder', s.finish_order,
        'submittedAt', s.submitted_at,
        'answers', COALESCE((
          SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
            'answerText', a.answer_text,
            'score', a.score
          ))
          FROM public.tutti_frutti_answers a
          WHERE a.submission_id = s.id
        ), '{}'::jsonb)
      ) ORDER BY s.finish_order)
      FROM public.tutti_frutti_submissions s
      JOIN public.tutti_frutti_match_groups mg
        ON mg.match_id = v_match.id AND mg.group_id = s.group_id
      WHERE s.round_id = v_round.id
    ), '[]'::jsonb),
    'roundScores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'roundId', r.id,
        'roundNumber', r.round_number,
        'letter', r.letter,
        'groupId', mg.group_id,
        'roundScore', COALESCE(sc.total, 0)
      ) ORDER BY r.round_number, mg.group_order)
      FROM public.tutti_frutti_rounds r
      JOIN public.tutti_frutti_match_groups mg ON mg.match_id = r.match_id
      LEFT JOIN LATERAL (
        SELECT SUM(a.score)::INT AS total
        FROM public.tutti_frutti_submissions s
        JOIN public.tutti_frutti_answers a ON a.submission_id = s.id
        WHERE s.round_id = r.id AND s.group_id = mg.group_id
      ) sc ON true
      WHERE r.match_id = v_match.id
        AND r.status IN ('review', 'results', 'closed')
    ), '[]'::jsonb),
    'serverNow', now()
  );
END;
$$;

-- 10.3 Reclamar token: el primer dispositivo que abre el QR queda vinculado
CREATE FUNCTION public.claim_tutti_frutti_token(p_token TEXT, p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_group public.groups%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF p_device_id IS NULL OR length(trim(p_device_id)) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Identificador de dispositivo inválido.');
  END IF;

  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  FOR UPDATE;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  IF v_token.claimed_device_id IS NULL THEN
    UPDATE public.tutti_frutti_group_tokens
    SET claimed_device_id = p_device_id,
        claimed_at = timezone('utc'::text, now())
    WHERE id = v_token.id;
  END IF;

  SELECT * INTO v_group FROM public.groups g WHERE g.id = v_token.group_id;

  RETURN jsonb_build_object(
    'success', true,
    'group', jsonb_build_object(
      'id', v_group.id,
      'name', v_group.name,
      'color', v_group.color
    )
  );
END;
$$;

-- 10.4 Estado del participante
CREATE FUNCTION public.get_tutti_frutti_player_state(p_token TEXT, p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_sub public.tutti_frutti_submissions%ROWTYPE;
BEGIN
  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  LIMIT 1;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('isValid', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'isValid', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  SELECT * INTO v_group FROM public.groups g WHERE g.id = v_token.group_id;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = v_token.competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;

    IF v_round.id IS NOT NULL THEN
      SELECT * INTO v_sub
      FROM public.tutti_frutti_submissions s
      WHERE s.round_id = v_round.id AND s.group_id = v_token.group_id
      LIMIT 1;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'isValid', true,
    'token', p_token,
    'deviceId', p_device_id,
    'isClaimedByThisDevice', v_token.claimed_device_id = p_device_id,
    'group', jsonb_build_object(
      'id', v_group.id,
      'name', v_group.name,
      'color', v_group.color
    ),
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_match.id,
      'name', v_match.name,
      'status', v_match.status
    ) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_round.id,
      'roundNumber', v_round.round_number,
      'letter', v_round.letter,
      'status', v_round.status,
      'endsAt', v_round.ends_at,
      'startsAt', v_round.starts_at,
      'durationSeconds', v_round.duration_seconds,
      'finishCount', v_round.finish_count,
      'multiplier', POWER(2, v_round.finish_count)::INT
    ) END,
    'sections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'mySubmission', CASE WHEN v_sub.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_sub.id,
      'finishOrder', v_sub.finish_order,
      'submittedAt', v_sub.submitted_at,
      'answers', COALESCE((
        SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
          'answerText', a.answer_text,
          'score', a.score
        ))
        FROM public.tutti_frutti_answers a
        WHERE a.submission_id = v_sub.id
      ), '{}'::jsonb),
      'totalScore', COALESCE((
        SELECT SUM(a.score)::INT
        FROM public.tutti_frutti_answers a
        WHERE a.submission_id = v_sub.id
      ), 0)
    ) END,
    'serverNow', now()
  );
END;
$$;

-- 10.5 Enviar respuestas (participante). Un envío por grupo y ronda.
CREATE FUNCTION public.submit_tutti_frutti_answers(
  p_token TEXT,
  p_device_id TEXT,
  p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_sub public.tutti_frutti_submissions%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_rs RECORD;
  v_text TEXT;
  v_finish_order INT;
  v_new_finish_count INT;
  v_new_ends_at TIMESTAMPTZ;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF p_device_id IS NULL OR length(trim(p_device_id)) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Identificador de dispositivo inválido.');
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Formato de respuestas inválido.');
  END IF;

  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  FOR UPDATE;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = v_token.competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay una partida activa.');
  END IF;

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = v_match.id
  ORDER BY r.round_number DESC
  LIMIT 1
  FOR UPDATE;

  IF v_round.id IS NULL OR v_round.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay una ronda en curso.');
  END IF;

  v_now := now();

  IF v_round.starts_at IS NOT NULL AND v_now < v_round.starts_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda aún no ha comenzado. Espera la cuenta regresiva.');
  END IF;

  IF v_round.ends_at IS NULL OR v_now > v_round.ends_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'El tiempo de la ronda ha terminado.');
  END IF;

  SELECT * INTO v_sub
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_round.id AND s.group_id = v_token.group_id
  LIMIT 1;

  IF v_sub.id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este grupo ya envió sus respuestas.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tutti_frutti_submissions s
    WHERE s.round_id = v_round.id AND s.device_id = p_device_id
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este dispositivo ya envió respuestas en esta ronda.'
    );
  END IF;

  SELECT COALESCE(MAX(s.finish_order), 0) + 1 INTO v_finish_order
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_round.id;

  INSERT INTO public.tutti_frutti_submissions (
    round_id, group_id, device_id, finish_order
  )
  VALUES (v_round.id, v_token.group_id, p_device_id, v_finish_order)
  RETURNING * INTO v_sub;

  -- Primera apertura válida del enlace: queda vinculado a este dispositivo.
  IF v_token.claimed_device_id IS NULL THEN
    UPDATE public.tutti_frutti_group_tokens
    SET claimed_device_id = p_device_id,
        claimed_at = v_now
    WHERE id = v_token.id;
  END IF;

  -- Insertar una fila por cada sección de la ronda (permite respuestas en blanco).
  FOR v_rs IN
    SELECT rs.id
    FROM public.tutti_frutti_round_sections rs
    WHERE rs.round_id = v_round.id
    ORDER BY rs.display_order
  LOOP
    v_text := NULL;
    SELECT TRIM(COALESCE(item->>'text', ''))
    INTO v_text
    FROM jsonb_array_elements(p_answers) AS item
    WHERE item->>'roundSectionId' = v_rs.id::text
    LIMIT 1;

    v_text := COALESCE(v_text, '');
    IF length(v_text) > 200 THEN
      v_text := LEFT(v_text, 200);
    END IF;

    INSERT INTO public.tutti_frutti_answers (
      submission_id, round_section_id, answer_text
    )
    VALUES (v_sub.id, v_rs.id, v_text);
  END LOOP;

  -- Aceleración: el tiempo restante se divide entre 2 por cada envío.
  v_new_finish_count := v_round.finish_count + 1;
  v_new_ends_at := v_now + ((v_round.ends_at - v_now) / 2);

  UPDATE public.tutti_frutti_rounds
  SET finish_count = v_new_finish_count,
      ends_at = v_new_ends_at
  WHERE id = v_round.id;

  RETURN jsonb_build_object(
    'success', true,
    'finishOrder', v_finish_order,
    'endsAt', v_new_ends_at,
    'finishCount', v_new_finish_count,
    'multiplier', POWER(2, v_new_finish_count)::INT,
    'serverNow', v_now
  );
END;
$$;

-- 10.6 Gestión de secciones
CREATE FUNCTION public.admin_manage_tutti_frutti_sections(
  p_competition_id UUID,
  p_action TEXT,
  p_section_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_display_order INT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_section public.tutti_frutti_sections%ROWTYPE;
  v_name TEXT;
  v_next_order INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_action = 'create' THEN
    v_name := TRIM(COALESCE(p_name, ''));
    IF length(v_name) = 0 OR length(v_name) > 100 THEN
      RETURN jsonb_build_object('success', false, 'error', 'El nombre de la sección es obligatorio (máx. 100 caracteres).');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id AND lower(s.name) = lower(v_name)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Ya existe una sección con ese nombre.');
    END IF;

    IF p_display_order IS NULL THEN
      SELECT COALESCE(MAX(s.display_order), -1) + 1 INTO v_next_order
      FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id;
    ELSE
      v_next_order := p_display_order;
    END IF;

    INSERT INTO public.tutti_frutti_sections (competition_id, name, display_order)
    VALUES (p_competition_id, v_name, v_next_order)
    RETURNING * INTO v_section;

    RETURN jsonb_build_object('success', true, 'section', to_jsonb(v_section));

  ELSIF p_action = 'update' THEN
    IF p_section_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Se requiere el ID de la sección.');
    END IF;

    SELECT * INTO v_section
    FROM public.tutti_frutti_sections s
    WHERE s.id = p_section_id AND s.competition_id = p_competition_id
    FOR UPDATE;

    IF v_section.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Sección no encontrada.');
    END IF;

    IF p_name IS NOT NULL THEN
      v_name := TRIM(p_name);
      IF length(v_name) = 0 OR length(v_name) > 100 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Nombre de sección inválido.');
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.tutti_frutti_sections s
        WHERE s.competition_id = p_competition_id
          AND lower(s.name) = lower(v_name)
          AND s.id <> p_section_id
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Ya existe una sección con ese nombre.');
      END IF;
    END IF;

    UPDATE public.tutti_frutti_sections
    SET name = COALESCE(v_name, name),
        display_order = COALESCE(p_display_order, display_order),
        is_active = COALESCE(p_is_active, is_active)
    WHERE id = p_section_id AND competition_id = p_competition_id
    RETURNING * INTO v_section;

    RETURN jsonb_build_object('success', true, 'section', to_jsonb(v_section));

  ELSIF p_action = 'delete' THEN
    IF p_section_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Se requiere el ID de la sección.');
    END IF;

    DELETE FROM public.tutti_frutti_sections
    WHERE id = p_section_id AND competition_id = p_competition_id
    RETURNING * INTO v_section;

    IF v_section.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Sección no encontrada.');
    END IF;

    RETURN jsonb_build_object('success', true, 'sectionId', p_section_id);

  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'Acción inválida.');
  END IF;
END;
$$;

-- 10.7 Asegurar tokens fijos por grupo
CREATE FUNCTION public.admin_ensure_tutti_frutti_tokens(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  INSERT INTO public.tutti_frutti_group_tokens (competition_id, group_id, token)
  SELECT p_competition_id, g.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ON CONFLICT (competition_id, group_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 10.8 Crear partida (congela grupos activos y asegura tokens)
CREATE FUNCTION public.admin_start_tutti_frutti_match(
  p_competition_id UUID,
  p_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_name TEXT;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_group_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  v_name := TRIM(COALESCE(p_name, ''));
  IF length(v_name) = 0 OR length(v_name) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'El nombre de la partida es obligatorio.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tutti_frutti_matches m
    WHERE m.competition_id = p_competition_id AND m.status = 'active'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya existe una partida activa. Termínala antes de crear otra.');
  END IF;

  SELECT COUNT(*) INTO v_group_count
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true;

  IF v_group_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay grupos activos para la partida.');
  END IF;

  IF v_group_count > 10 THEN
    RETURN jsonb_build_object('success', false, 'error', 'El máximo es de 10 grupos por partida.');
  END IF;

  INSERT INTO public.tutti_frutti_matches (competition_id, name, created_by)
  VALUES (p_competition_id, v_name, v_uid)
  RETURNING * INTO v_match;

  INSERT INTO public.tutti_frutti_match_groups (
    match_id, group_id, group_name, group_color, group_order
  )
  SELECT v_match.id, g.id, g.name, g.color, g.display_order
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ORDER BY g.display_order, g.name;

  INSERT INTO public.tutti_frutti_group_tokens (competition_id, group_id, token)
  SELECT p_competition_id, g.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ON CONFLICT (competition_id, group_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
END;
$$;

-- 10.9 Iniciar ronda (estado 'letter': ruleta de letras)
CREATE FUNCTION public.admin_start_tutti_frutti_round(p_match_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_last public.tutti_frutti_rounds%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_round_number INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Partida no encontrada.');
  END IF;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  SELECT * INTO v_last
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = p_match_id
  ORDER BY r.round_number DESC
  LIMIT 1;

  IF v_last.id IS NOT NULL AND v_last.status IN ('letter', 'reveal', 'playing', 'review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Termina o cancela la ronda actual antes de iniciar otra.');
  END IF;

  SELECT COALESCE(MAX(r.round_number), 0) + 1 INTO v_round_number
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = p_match_id;

  INSERT INTO public.tutti_frutti_rounds (
    match_id, round_number, letter, status, duration_seconds
  )
  VALUES (p_match_id, v_round_number, 'A', 'letter', 120)
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'round', to_jsonb(v_round));
END;
$$;

-- 10.10 Detener letra: fija letra, elige 7 secciones y pasa a 'reveal'
CREATE FUNCTION public.admin_lock_tutti_frutti_round(
  p_round_id UUID,
  p_letter TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_letter TEXT;
  v_sections_count INT;
  v_active_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  v_letter := UPPER(TRIM(COALESCE(p_letter, '')));
  IF v_letter NOT IN (
    'A','B','C','D','E','F','G','H','I','J','K','L','M','N','Ñ',
    'O','P','Q','R','S','T','U','V','W','X','Y','Z'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Letra inválida.');
  END IF;

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status <> 'letter' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La letra de esta ronda ya fue fijada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.tutti_frutti_sections s
  WHERE s.competition_id = v_match.competition_id AND s.is_active = true;

  IF v_active_count < 7 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Configura al menos 7 secciones activas antes de iniciar la ronda.');
  END IF;

  DELETE FROM public.tutti_frutti_round_sections rs WHERE rs.round_id = p_round_id;

  INSERT INTO public.tutti_frutti_round_sections (
    round_id, section_id, section_name, display_order
  )
  SELECT p_round_id, picked.id, picked.name, picked.ord
  FROM (
    SELECT s.id, s.name, ((row_number() OVER ()) - 1)::INT AS ord
    FROM (
      SELECT id, name
      FROM public.tutti_frutti_sections
      WHERE competition_id = v_match.competition_id AND is_active = true
      ORDER BY random()
      LIMIT 7
    ) s
  ) picked;

  SELECT COUNT(*) INTO v_sections_count
  FROM public.tutti_frutti_round_sections rs
  WHERE rs.round_id = p_round_id;

  UPDATE public.tutti_frutti_rounds
  SET letter = v_letter,
      status = 'reveal',
      duration_seconds = 120,
      started_at = NULL,
      starts_at = NULL,
      ends_at = NULL,
      finish_count = 0,
      review_group_id = NULL
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round),
    'sectionsCount', v_sections_count
  );
END;
$$;

-- 10.10b Comenzar ronda: cuenta regresiva 3-2-1 y luego 120 s de juego
CREATE FUNCTION public.admin_begin_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_starts_at TIMESTAMPTZ;
  v_sections_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  IF v_round.status <> 'reveal' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La letra de la ronda aún no está lista o la ronda ya comenzó.');
  END IF;

  SELECT COUNT(*) INTO v_sections_count
  FROM public.tutti_frutti_round_sections rs
  WHERE rs.round_id = p_round_id;

  IF v_sections_count < 7 THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda no tiene 7 secciones sorteadas.');
  END IF;

  v_now := now();
  v_starts_at := v_now + interval '3 seconds';

  UPDATE public.tutti_frutti_rounds
  SET status = 'playing',
      duration_seconds = 120,
      started_at = v_now,
      starts_at = v_starts_at,
      ends_at = v_starts_at + interval '120 seconds',
      finish_count = 0
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round),
    'countdownSeconds', 3
  );
END;
$$;

-- 10.10c Seleccionar grupo para la pantalla /display durante revisión/resultados
CREATE FUNCTION public.admin_set_tutti_frutti_review_group(
  p_round_id UUID,
  p_group_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.id IS NULL OR v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  IF v_round.status NOT IN ('review', 'results') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Selecciona un grupo durante la revisión o resultados de la ronda.'
    );
  END IF;

  IF p_group_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.tutti_frutti_match_groups mg
    WHERE mg.match_id = v_round.match_id
      AND mg.group_id = p_group_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El grupo no pertenece a esta partida.');
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET review_group_id = p_group_id
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round)
  );
END;
$$;

-- 10.11 Finalizar ronda (pasa a revisión)
CREATE FUNCTION public.admin_finish_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_new_status TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status IN ('letter', 'reveal') THEN
    v_new_status := 'closed';
  ELSIF v_round.status = 'playing' THEN
    v_new_status := 'review';
  ELSE
    RETURN jsonb_build_object('success', true, 'status', v_round.status);
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = v_new_status
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'status', v_round.status, 'round', to_jsonb(v_round));
END;
$$;

-- 10.12 Puntuar respuesta (0 / 50 / 100)
CREATE FUNCTION public.admin_score_tutti_frutti_answer(
  p_answer_id UUID,
  p_score INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round_status TEXT;
  v_match_status TEXT;
  v_answer public.tutti_frutti_answers%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_score IS NULL OR p_score NOT IN (0, 50, 100) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Puntuación inválida. Usa 0, 50 o 100.');
  END IF;

  SELECT * INTO v_answer
  FROM public.tutti_frutti_answers a
  WHERE a.id = p_answer_id
  FOR UPDATE;

  IF v_answer.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Respuesta no encontrada.');
  END IF;

  SELECT r.status, m.status
  INTO v_round_status, v_match_status
  FROM public.tutti_frutti_submissions s
  JOIN public.tutti_frutti_rounds r ON r.id = s.round_id
  JOIN public.tutti_frutti_matches m ON m.id = r.match_id
  WHERE s.id = v_answer.submission_id;

  IF v_match_status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya finalizó.');
  END IF;

  IF v_round_status NOT IN ('review', 'results') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo se puede puntuar durante la revisión de la ronda.');
  END IF;

  UPDATE public.tutti_frutti_answers
  SET score = p_score,
      scored_by = v_uid,
      scored_at = timezone('utc'::text, now())
  WHERE id = p_answer_id
  RETURNING * INTO v_answer;

  RETURN jsonb_build_object('success', true, 'answer', to_jsonb(v_answer));
END;
$$;

-- 10.13 Publicar resultados de la ronda
CREATE FUNCTION public.admin_publish_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status IN ('letter', 'reveal', 'playing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Finaliza la ronda antes de publicar resultados.');
  END IF;

  IF v_round.status = 'closed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda fue cancelada.');
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = 'results'
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'round', to_jsonb(v_round));
END;
$$;

-- 10.14 Terminar partida
CREATE FUNCTION public.admin_finish_tutti_frutti_match(p_match_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Partida no encontrada.');
  END IF;

  IF v_match.status = 'finished' THEN
    RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = 'closed'
  WHERE match_id = p_match_id
    AND status IN ('letter', 'reveal', 'playing', 'review');

  UPDATE public.tutti_frutti_matches
  SET status = 'finished',
      finished_at = timezone('utc'::text, now())
  WHERE id = p_match_id
  RETURNING * INTO v_match;

  RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
END;
$$;

-- 10.15 Cambiar la proyección a/desde la escena Tutti Frutti
CREATE FUNCTION public.admin_set_tutti_frutti_scene(
  p_competition_id UUID,
  p_scene TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_scene IS NULL OR p_scene NOT IN ('tutti_frutti', 'scoreboard') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escena de proyección inválida.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.competitions c WHERE c.id = p_competition_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'La competencia indicada no existe.');
  END IF;

  INSERT INTO public.competition_display_state (
    competition_id, scene, ceremony_publication_id, updated_by, updated_at
  )
  VALUES (p_competition_id, p_scene, NULL, v_uid, timezone('utc'::text, now()))
  ON CONFLICT (competition_id) DO UPDATE
  SET scene = EXCLUDED.scene,
      ceremony_publication_id = NULL,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_state;

  RETURN jsonb_build_object('success', true, 'scene', v_state.scene);
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. Grants
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_get_tutti_frutti_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_tutti_frutti_state(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_display_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_display_state(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_ensure_tutti_frutti_tokens(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ensure_tutti_frutti_tokens(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_start_tutti_frutti_match(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_tutti_frutti_match(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_start_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_lock_tutti_frutti_round(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_lock_tutti_frutti_round(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_begin_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_begin_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_tutti_frutti_review_group(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_tutti_frutti_review_group(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_finish_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finish_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_score_tutti_frutti_answer(UUID, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_score_tutti_frutti_answer(UUID, INT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_publish_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_finish_tutti_frutti_match(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finish_tutti_frutti_match(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_tutti_frutti_scene(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_tutti_frutti_scene(UUID, TEXT) TO authenticated;

COMMIT;
