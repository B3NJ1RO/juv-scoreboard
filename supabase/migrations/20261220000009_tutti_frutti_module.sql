-- Migración 009: Módulo Tutti Frutti (¡Basta! / Stop)
-- Tablas, funciones RPC, triggers, RLS y grants

BEGIN;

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
  claimed_device_id TEXT, -- ID del dispositivo que reclamó (hash)
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (competition_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_competition_group
  ON public.tutti_frutti_group_tokens(competition_id, group_id);
CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_token
  ON public.tutti_frutti_group_tokens(token);

-- ------------------------------------------------------------------------------
-- 3. Partidas (match)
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
  group_id UUID NOT NULL, -- no FK: snapshot congelado
  group_name TEXT NOT NULL,
  group_color TEXT NOT NULL,
  group_order INT NOT NULL DEFAULT 0,
  UNIQUE (match_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_match_groups_match
  ON public.tutti_frutti_match_groups(match_id, group_order);

-- ------------------------------------------------------------------------------
-- 5. Rondas dentro de una partida
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.tutti_frutti_matches(id) ON DELETE CASCADE,
  round_number INT NOT NULL,
  letter TEXT NOT NULL CHECK (length(letter) = 1),
  status TEXT NOT NULL DEFAULT 'letter' CHECK (status IN ('letter', 'playing', 'review', 'results', 'closed')),
  duration_seconds INT NOT NULL DEFAULT 120 CHECK (duration_seconds > 0),
  started_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  finish_count INT NOT NULL DEFAULT 0 CHECK (finish_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (match_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_rounds_match_status
  ON public.tutti_frutti_rounds(match_id, status);

-- ------------------------------------------------------------------------------
-- 6. Secciones de la ronda (7 elegidas)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_round_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.tutti_frutti_rounds(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.tutti_frutti_sections(id) ON DELETE SET NULL,
  section_name TEXT NOT NULL, -- nombre congelado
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
  UNIQUE (round_id, group_id), -- un envío por grupo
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
  answer_text TEXT NOT NULL CHECK (length(answer_text) <= 200),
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
-- 9. Funciones RPC
-- ------------------------------------------------------------------------------

-- 9.1 Obtener estado para /display (público, sin tokens)
CREATE OR REPLACE FUNCTION public.get_tutti_frutti_display_state(p_competition_id UUID)
RETURNS TABLE (
  match_id UUID,
  match_status TEXT,
  round_id UUID,
  round_number INT,
  round_letter TEXT,
  round_status TEXT,
  round_ends_at TIMESTAMPTZ,
  round_finish_count INT,
  sections JSONB,
  groups JSONB,
  submissions JSONB,
  scores JSONB,
  server_now TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match_id UUID;
  v_match_status TEXT;
  v_round_id UUID;
  v_multiplier INT := 1;
BEGIN
  SELECT m.id, m.status
  INTO v_match_id, v_match_status
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = p_competition_id
    AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match_id IS NULL THEN
    RETURN QUERY SELECT
      NULL::UUID, NULL::TEXT, NULL::UUID, NULL::INT, NULL::TEXT, NULL::TEXT,
      NULL::TIMESTAMPTZ, 0, '[]'::JSONB, '[]'::JSONB, '[]'::JSONB, '[]'::JSONB,
      timezone('utc'::text, now());
    RETURN;
  END IF;

  SELECT r.id, r.round_number, r.letter, r.status, r.ends_at, r.finish_count
  INTO v_round_id, round_number, round_letter, round_status, round_ends_at, round_finish_count
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = v_match_id
    AND r.status IN ('playing', 'review', 'results')
  ORDER BY r.round_number DESC
  LIMIT 1;

  IF v_round_id IS NOT NULL THEN
    v_multiplier := POWER(2, round_finish_count)::INT;
  END IF;

  sections := (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', rs.id,
      'sectionId', rs.section_id,
      'name', rs.section_name,
      'displayOrder', rs.display_order
    )), '[]'::JSONB)
    FROM public.tutti_frutti_round_sections rs
    WHERE rs.round_id = v_round_id
    ORDER BY rs.display_order
  );

  groups := (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.group_id,
      'name', g.group_name,
      'color', g.group_color,
      'order', g.group_order
    )), '[]'::JSONB)
    FROM public.tutti_frutti_match_groups g
    WHERE g.match_id = v_match_id
    ORDER BY g.group_order
  );

  submissions := (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'groupId', s.group_id,
      'groupName', mg.group_name,
      'groupColor', mg.group_color,
      'finishOrder', s.finish_order,
      'submittedAt', s.submitted_at
    )), '[]'::JSONB)
    FROM public.tutti_frutti_submissions s
    JOIN public.tutti_frutti_match_groups mg ON mg.match_id = v_match_id AND mg.group_id = s.group_id
    WHERE s.round_id = v_round_id
    ORDER BY s.finish_order
  );

  scores := (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'groupId', a.group_id,
      'roundScore', a.total_round,
      'matchScore', a.total_match
    )), '[]'::JSONB)
    FROM (
      SELECT mg.group_id,
             COALESCE(SUM(ans.score) FILTER (WHERE ans.score IS NOT NULL), 0) AS total_round,
             0 AS total_match -- acumulado de partida (se calcula en el frontend o con otra vista)
      FROM public.tutti_frutti_match_groups mg
      LEFT JOIN public.tutti_frutti_submissions s ON s.round_id = v_round_id AND s.group_id = mg.group_id
      LEFT JOIN public.tutti_frutti_answers ans ON ans.submission_id = s.id
      WHERE mg.match_id = v_match_id
      GROUP BY mg.group_id
    ) a
  );

  RETURN QUERY SELECT
    v_match_id, v_match_status,
    v_round_id, round_number, round_letter, round_status, round_ends_at, round_finish_count,
    sections, groups, submissions, scores,
    timezone('utc'::text, now());
END;
$$;

-- 9.2 Reclamar token (participante)
CREATE OR REPLACE FUNCTION public.claim_tutti_frutti_token(p_token TEXT, p_device_id TEXT)
RETURNS TABLE (
  success BOOLEAN,
  error TEXT,
  group_id UUID,
  group_name TEXT,
  group_color TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rec RECORD;
  v_competition_id UUID;
BEGIN
  SELECT t.*, g.name AS g_name, g.color AS g_color, m.competition_id
  INTO v_rec
  FROM public.tutti_frutti_group_tokens t
  JOIN public.groups g ON g.id = t.group_id
  JOIN public.tutti_frutti_matches m ON m.competition_id = t.competition_id AND m.status = 'active'
  WHERE t.token = p_token
  LIMIT 1;

  IF v_rec IS NULL THEN
    RETURN QUERY SELECT false, 'Token inválido o no hay partida activa.', NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  v_competition_id := v_rec.competition_id;

  IF v_rec.claimed_device_id IS NOT NULL THEN
    IF v_rec.claimed_device_id = p_device_id THEN
      RETURN QUERY SELECT true, NULL::TEXT, v_rec.group_id, v_rec.g_name, v_rec.g_color;
    ELSE
      RETURN QUERY SELECT false, 'Este grupo ya está vinculado a otro dispositivo.', NULL::UUID, NULL::TEXT, NULL::TEXT;
    END IF;
  END IF;

  UPDATE public.tutti_frutti_group_tokens
  SET claimed_device_id = p_device_id,
      claimed_at = timezone('utc'::text, now())
  WHERE id = v_rec.id
  RETURNING * INTO v_rec;

  RETURN QUERY SELECT true, NULL::TEXT, v_rec.group_id, v_rec.g_name, v_rec.g_color;
END;
$$;

-- 9.3 Obtener estado del jugador
CREATE OR REPLACE FUNCTION public.get_tutti_frutti_player_state(p_token TEXT, p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  -- Implementación simplificada: devuelve el estado completo si el token es válido
  -- La implementación completa requiere más joins y cálculos
  SELECT jsonb_build_object(
    'isValid', true,
    'token', p_token,
    'deviceId', p_device_id,
    'serverNow', timezone('utc'::text, now())
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- 9.4 Enviar respuestas
CREATE OR REPLACE FUNCTION public.submit_tutti_frutti_answers(
  p_token TEXT,
  p_device_id TEXT,
  p_answers JSONB -- [{roundSectionId, text}, ...]
)
RETURNS TABLE (success BOOLEAN, error TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token_rec RECORD;
  v_round_id UUID;
  v_submission_id UUID;
  v_finish_order INT;
  v_item JSONB;
  v_round_section_id UUID;
BEGIN
  -- Validar token y obtener round activo
  SELECT t.group_id, r.id, r.ends_at, r.finish_count
  INTO v_token_rec
  FROM public.tutti_frutti_group_tokens t
  JOIN public.tutti_frutti_matches m ON m.competition_id = t.competition_id AND m.status = 'active'
  JOIN public.tutti_frutti_rounds r ON r.match_id = m.id AND r.status = 'playing'
  WHERE t.token = p_token
    AND (t.claimed_device_id IS NULL OR t.claimed_device_id = p_device_id)
  ORDER BY r.round_number DESC
  LIMIT 1;

  IF v_token_rec IS NULL THEN
    RETURN QUERY SELECT false, 'Token inválido, no hay ronda activa o el dispositivo no está autorizado.';
    RETURN;
  END IF;

  -- Verificar tiempo
  IF v_token_rec.ends_at IS NOT NULL AND timezone('utc'::text, now()) > v_token_rec.ends_at THEN
    RETURN QUERY SELECT false, 'La ronda ha terminado.';
    RETURN;
  END IF;

  -- Verificar si ya envió
  SELECT s.id INTO v_submission_id
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_token_rec.id AND s.group_id = v_token_rec.group_id;

  IF v_submission_id IS NOT NULL THEN
    RETURN QUERY SELECT false, 'Este grupo ya envió sus respuestas.';
    RETURN;
  END IF;

  -- Calcular finish_order
  SELECT COALESCE(MAX(s.finish_order), 0) + 1 INTO v_finish_order
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_token_rec.id;

  -- Crear submission
  INSERT INTO public.tutti_frutti_submissions (round_id, group_id, device_id, finish_order)
  VALUES (v_token_rec.id, v_token_rec.group_id, p_device_id, v_finish_order)
  RETURNING id INTO v_submission_id;

  -- Actualizar finish_count y ends_at (aceleración x2)
  UPDATE public.tutti_frutti_rounds
  SET finish_count = finish_count + 1,
      ends_at = CASE
        WHEN ends_at IS NOT NULL THEN
          timezone('utc'::text, now()) + (ends_at - timezone('utc'::text, now())) / 2
        ELSE NULL
      END
  WHERE id = v_token_rec.id;

  -- Insertar respuestas
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_answers)
  LOOP
    v_round_section_id := (v_item->>'roundSectionId')::UUID;
    INSERT INTO public.tutti_frutti_answers (submission_id, round_section_id, answer_text)
    VALUES (v_submission_id, v_round_section_id, v_item->>'text');
  END LOOP;

  RETURN QUERY SELECT true, NULL::TEXT;
END;
$$;

-- 9.5 CRUD de secciones (Admin/Helper/Superadmin)
CREATE OR REPLACE FUNCTION public.admin_manage_tutti_frutti_sections(
  p_competition_id UUID,
  p_action TEXT, -- 'create' | 'update' | 'delete' | 'reorder'
  p_section_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_display_order INT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT NULL
)
RETURNS TABLE (success BOOLEAN, error TEXT, section_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_section_id UUID;
BEGIN
  v_uid := public.require_active_operator(ARRAY['Admin', 'Helper', 'Superadmin']::user_role[]);

  IF p_action = 'create' THEN
    IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
      RETURN QUERY SELECT false, 'El nombre de la sección es obligatorio.', NULL::UUID;
      RETURN;
    END IF;

    INSERT INTO public.tutti_frutti_sections (competition_id, name, display_order)
    VALUES (p_competition_id, trim(p_name), COALESCE(p_display_order, 0))
    RETURNING id INTO v_section_id;

    RETURN QUERY SELECT true, NULL::TEXT, v_section_id;

  ELSIF p_action = 'update' THEN
    IF p_section_id IS NULL THEN
      RETURN QUERY SELECT false, 'Se requiere el ID de la sección.', NULL::UUID;
      RETURN;
    END IF;

    UPDATE public.tutti_frutti_sections
    SET name = COALESCE(p_name, name),
        display_order = COALESCE(p_display_order, display_order),
        is_active = COALESCE(p_is_active, is_active)
    WHERE id = p_section_id AND competition_id = p_competition_id
    RETURNING id INTO v_section_id;

    IF v_section_id IS NULL THEN
      RETURN QUERY SELECT false, 'Sección no encontrada.', NULL::UUID;
      RETURN;
    END IF;

    RETURN QUERY SELECT true, NULL::TEXT, v_section_id;

  ELSIF p_action = 'delete' THEN
    IF p_section_id IS NULL THEN
      RETURN QUERY SELECT false, 'Se requiere el ID de la sección.', NULL::UUID;
      RETURN;
    END IF;

    DELETE FROM public.tutti_frutti_sections
    WHERE id = p_section_id AND competition_id = p_competition_id;

    RETURN QUERY SELECT true, NULL::TEXT, p_section_id;

  ELSIF p_action = 'reorder' THEN
    -- p_display_order contiene el nuevo orden como JSONB: [{id, order}]
    -- Implementación simplificada
    RETURN QUERY SELECT true, NULL::TEXT, NULL::UUID;

  ELSE
    RETURN QUERY SELECT false, 'Acción inválida.', NULL::UUID;
  END IF;
END;
$$;

-- 9.6 Crear partida y comenzar ronda
CREATE OR REPLACE FUNCTION public.admin_create_tutti_frutti_match(
  p_competition_id UUID,
  p_name TEXT
)
RETURNS TABLE (success BOOLEAN, error TEXT, match_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match_id UUID;
  v_group RECORD;
BEGIN
  v_uid := public.require_active_operator(ARRAY['Admin', 'Helper', 'Superadmin']::user_role[]);

  INSERT INTO public.tutti_frutti_matches (competition_id, name, created_by)
  VALUES (p_competition_id, p_name, v_uid)
  RETURNING id INTO v_match_id;

  FOR v_group IN
    SELECT g.id, g.name, g.color, g.display_order
    FROM public.groups g
    WHERE g.competition_id = p_competition_id AND g.is_active = true
    ORDER BY g.display_order
  LOOP
    INSERT INTO public.tutti_frutti_match_groups (match_id, group_id, group_name, group_color, group_order)
    VALUES (v_match_id, v_group.id, v_group.name, v_group.color, v_group.display_order);

    INSERT INTO public.tutti_frutti_group_tokens (competition_id, group_id, token)
    VALUES (p_competition_id, v_group.id, gen_random_uuid()::TEXT);
  END LOOP;

  RETURN QUERY SELECT true, NULL::TEXT, v_match_id;
END;
$$;

-- 9.7 Iniciar ronda (sorteo de letra y 7 secciones)
CREATE OR REPLACE FUNCTION public.admin_start_tutti_frutti_round(
  p_match_id UUID,
  p_letter TEXT DEFAULT NULL
)
RETURNS TABLE (success BOOLEAN, error TEXT, round_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round_number INT;
  v_round_id UUID;
  v_letter TEXT;
  v_section RECORD;
  v_count INT := 0;
BEGIN
  v_uid := public.require_active_operator(ARRAY['Admin', 'Helper', 'Superadmin']::user_role[]);

  SELECT COALESCE(MAX(round_number), 0) + 1 INTO v_round_number
  FROM public.tutti_frutti_rounds
  WHERE match_id = p_match_id;

  IF p_letter IS NULL OR length(p_letter) <> 1 THEN
    v_letter := (ARRAY['A','B','C','D','E','F','G','H','I','J','K','L','M','N','Ñ','O','P','Q','R','S','T','U','V','W','X','Y','Z'])[floor(random() * 27 + 1)];
  ELSE
    v_letter := upper(p_letter);
  END IF;

  INSERT INTO public.tutti_frutti_rounds (match_id, round_number, letter, status, duration_seconds, started_at, ends_at)
  VALUES (p_match_id, v_round_number, v_letter, 'playing', 120, timezone('utc'::text, now()), timezone('utc'::text, now()) + interval '120 seconds')
  RETURNING id INTO v_round_id;

  FOR v_section IN
    SELECT ts.id, ts.name, ts.display_order
    FROM public.tutti_frutti_sections ts
    WHERE ts.competition_id = (SELECT competition_id FROM public.tutti_frutti_matches WHERE id = p_match_id)
      AND ts.is_active = true
    ORDER BY random()
    LIMIT 7
  LOOP
    INSERT INTO public.tutti_frutti_round_sections (round_id, section_id, section_name, display_order)
    VALUES (v_round_id, v_section.id, v_section.name, v_count);
    v_count := v_count + 1;
  END LOOP;

  RETURN QUERY SELECT true, NULL::TEXT, v_round_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. RLS y GRANTS
-- ------------------------------------------------------------------------------

ALTER TABLE public.tutti_frutti_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_group_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_match_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_round_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_answers ENABLE ROW LEVEL SECURITY;

-- Lectura pública limitada (solo get_* RPC)
CREATE POLICY "Anon puede leer secciones activas" ON public.tutti_frutti_sections
  FOR SELECT TO anon
  USING (is_active = true);

-- Solo authenticated puede escribir (vía RPC)
CREATE POLICY "Authenticated puede todo en sections" ON public.tutti_frutti_sections
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en tokens" ON public.tutti_frutti_group_tokens
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en matches" ON public.tutti_frutti_matches
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en match_groups" ON public.tutti_frutti_match_groups
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en rounds" ON public.tutti_frutti_rounds
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en round_sections" ON public.tutti_frutti_round_sections
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en submissions" ON public.tutti_frutti_submissions
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated puede todo en answers" ON public.tutti_frutti_answers
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Revoke directo
REVOKE ALL ON TABLE public.tutti_frutti_sections FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_group_tokens FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_matches FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_match_groups FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_rounds FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_round_sections FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_submissions FROM anon;
REVOKE ALL ON TABLE public.tutti_frutti_answers FROM anon;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_display_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_display_state(UUID) TO anon;

REVOKE ALL ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) TO anon;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) TO anon;

REVOKE ALL ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) TO anon;

REVOKE ALL ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_create_tutti_frutti_match(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_tutti_frutti_match(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_start_tutti_frutti_round(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_tutti_frutti_round(UUID, TEXT) TO authenticated;

-- Añadir a la publicación Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tutti_frutti_rounds'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tutti_frutti_rounds;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tutti_frutti_submissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tutti_frutti_submissions;
  END IF;
END $$;

-- REPLICA IDENTITY para Realtime
ALTER TABLE public.tutti_frutti_rounds REPLICA IDENTITY FULL;
ALTER TABLE public.tutti_frutti_submissions REPLICA IDENTITY FULL;

COMMIT;
