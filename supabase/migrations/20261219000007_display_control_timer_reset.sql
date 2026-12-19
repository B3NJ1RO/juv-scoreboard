-- ==============================================================================
-- MIGRATION 007: Control de proyección, ceremonia compartida, contador,
-- reinicio auditable de puntuaciones, orden de grupos y borrado de versiones
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Rondas / reinicio auditable de puntuaciones
-- ------------------------------------------------------------------------------
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS score_epoch INT NOT NULL DEFAULT 0;

ALTER TABLE public.score_movements
  ADD COLUMN IF NOT EXISTS score_epoch INT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_competitions_score_epoch'
  ) THEN
    ALTER TABLE public.competitions
      ADD CONSTRAINT chk_competitions_score_epoch CHECK (score_epoch >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_score_movements_score_epoch'
  ) THEN
    ALTER TABLE public.score_movements
      ADD CONSTRAINT chk_score_movements_score_epoch CHECK (score_epoch >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.competition_score_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  epoch_number INT NOT NULL CHECK (epoch_number >= 1),
  reset_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reset_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  previous_score_sum BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT uq_competition_reset_epoch UNIQUE (competition_id, epoch_number)
);

CREATE INDEX IF NOT EXISTS idx_score_resets_comp_at
  ON public.competition_score_resets (competition_id, reset_at DESC);
CREATE INDEX IF NOT EXISTS idx_score_movements_epoch
  ON public.score_movements (competition_id, score_epoch, undone);

-- ------------------------------------------------------------------------------
-- 2. Estado de proyección y contador compartido
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competition_display_state (
  competition_id UUID PRIMARY KEY REFERENCES public.competitions(id) ON DELETE CASCADE,
  scene TEXT NOT NULL DEFAULT 'scoreboard' CHECK (scene IN ('scoreboard', 'ceremony')),
  ceremony_publication_id UUID REFERENCES public.competition_result_publications(id) ON DELETE SET NULL,
  timer_status TEXT NOT NULL DEFAULT 'stopped' CHECK (timer_status IN ('stopped', 'running', 'paused')),
  timer_duration_seconds INT NOT NULL DEFAULT 0 CHECK (timer_duration_seconds >= 0),
  timer_remaining_seconds INT NOT NULL DEFAULT 0 CHECK (timer_remaining_seconds >= 0),
  timer_ends_at TIMESTAMPTZ,
  timer_show_minutes BOOLEAN NOT NULL DEFAULT false,
  timer_sequence BIGINT NOT NULL DEFAULT 0,
  timer_last_action TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ------------------------------------------------------------------------------
-- 3. Perfil: proteger al menos un Superadmin activo
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_role_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_role public.user_role;
  v_remaining_superadmins INT;
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- El servicio de servidor (Edge Function verificada) puede asignar roles.
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
       AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      SELECT role INTO v_caller_role
      FROM public.profiles
      WHERE id = auth.uid();

      IF v_caller_role IS NULL OR v_caller_role <> 'Superadmin'::public.user_role THEN
        RAISE EXCEPTION 'Acceso denegado: Solo los usuarios con rol Superadmin pueden modificar privilegios o roles de usuario.';
      END IF;
    END IF;
  END IF;

  IF OLD.role = 'Superadmin'::public.user_role
     AND OLD.is_active = true
     AND (NEW.role <> 'Superadmin'::public.user_role OR NEW.is_active = false) THEN
    SELECT COUNT(*) INTO v_remaining_superadmins
    FROM public.profiles
    WHERE role = 'Superadmin'::public.user_role
      AND is_active = true
      AND id <> OLD.id;

    IF v_remaining_superadmins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Superadmin activo en el sistema.';
    END IF;
  END IF;

  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.enforce_profile_delete_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_remaining_superadmins INT;
BEGIN
  IF OLD.role = 'Superadmin'::public.user_role AND OLD.is_active = true THEN
    SELECT COUNT(*) INTO v_remaining_superadmins
    FROM public.profiles
    WHERE role = 'Superadmin'::public.user_role
      AND is_active = true
      AND id <> OLD.id;

    IF v_remaining_superadmins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Superadmin activo en el sistema.';
    END IF;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profile_role_protection ON public.profiles;
CREATE TRIGGER trg_profile_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_protection();

DROP TRIGGER IF EXISTS trg_profile_delete_protection ON public.profiles;
CREATE TRIGGER trg_profile_delete_protection
  BEFORE DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_delete_protection();

-- ------------------------------------------------------------------------------
-- 4. Sincronización de puntajes respetando la ronda vigente
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_group_score_from_movement()
RETURNS TRIGGER AS $$
DECLARE
  v_current_epoch INT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT score_epoch INTO v_current_epoch
    FROM public.competitions
    WHERE id = NEW.competition_id;

    IF NEW.undone = false AND NEW.score_epoch = COALESCE(v_current_epoch, 0) THEN
      UPDATE public.groups
      SET score = score + NEW.points,
          updated_at = timezone('utc'::text, now())
      WHERE id = NEW.group_id;
    END IF;
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.undone = true AND NEW.undone = true AND (OLD.undone_at IS NOT NULL AND NEW.undone_at != OLD.undone_at) THEN
      RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.';
    END IF;

    SELECT score_epoch INTO v_current_epoch
    FROM public.competitions
    WHERE id = NEW.competition_id;

    IF OLD.undone = false AND NEW.undone = true AND NEW.score_epoch = COALESCE(v_current_epoch, 0) THEN
      UPDATE public.groups
      SET score = score - NEW.points,
          updated_at = timezone('utc'::text, now())
      WHERE id = NEW.group_id;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 5. RPC de movimientos: guardan la ronda actual y bloquean reversión de rondas
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_score(
  p_group_id UUID,
  p_points INTEGER,
  p_operation_type TEXT DEFAULT 'custom',
  p_reason TEXT DEFAULT NULL
)
RETURNS public.score_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_group public.groups%ROWTYPE;
  v_competition public.competitions%ROWTYPE;
  v_movement public.score_movements%ROWTYPE;
  v_reason TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin', 'Helper']::public.user_role[]
  );

  IF p_points IS NULL OR p_points = 0 THEN
    RAISE EXCEPTION 'La cantidad de puntos debe ser un entero distinto de cero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_operation_type IS NULL OR p_operation_type NOT IN ('quick', 'custom') THEN
    RAISE EXCEPTION 'Tipo de operación no permitido para un movimiento individual.'
      USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NOT NULL AND char_length(btrim(p_reason)) > 300 THEN
    RAISE EXCEPTION 'La nota opcional no puede superar 300 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = p_group_id
  FOR KEY SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_group.is_active THEN
    RAISE EXCEPTION 'No se pueden registrar puntos en un grupo inactivo.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = v_group.competition_id;

  IF NOT FOUND OR v_competition.status <> 'active' THEN
    RAISE EXCEPTION 'La competencia no está activa.'
      USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

  INSERT INTO public.score_movements (
    competition_id,
    group_id,
    points,
    operation_type,
    reason,
    created_by,
    score_epoch
  )
  VALUES (
    v_group.competition_id,
    v_group.id,
    p_points,
    p_operation_type,
    v_reason,
    v_uid,
    v_competition.score_epoch
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_bulk_score(
  p_competition_id UUID,
  p_points INTEGER,
  p_reason TEXT DEFAULT NULL
)
RETURNS SETOF public.score_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_movement public.score_movements%ROWTYPE;
  v_reason TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin', 'Helper']::public.user_role[]
  );

  IF p_points IS NULL OR p_points = 0 THEN
    RAISE EXCEPTION 'La cantidad de puntos debe ser un entero distinto de cero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NOT NULL AND char_length(btrim(p_reason)) > 300 THEN
    RAISE EXCEPTION 'La nota opcional no puede superar 300 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = p_competition_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_competition.status <> 'active' THEN
    RAISE EXCEPTION 'La competencia no está activa.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.groups
    WHERE competition_id = p_competition_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'No hay grupos activos para aplicar la puntuación global.'
      USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

  FOR v_group IN
    SELECT *
    FROM public.groups
    WHERE competition_id = p_competition_id
      AND is_active = true
    ORDER BY display_order ASC, name ASC
    FOR KEY SHARE
  LOOP
    INSERT INTO public.score_movements (
      competition_id,
      group_id,
      points,
      operation_type,
      reason,
      created_by,
      score_epoch
    )
    VALUES (
      p_competition_id,
      v_group.id,
      p_points,
      'bulk',
      v_reason,
      v_uid,
      v_competition.score_epoch
    )
    RETURNING * INTO v_movement;

    RETURN NEXT v_movement;
  END LOOP;

  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_undo_score_movement(p_movement_id UUID)
RETURNS public.score_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_movement public.score_movements%ROWTYPE;
  v_current_epoch INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  SELECT * INTO v_movement
  FROM public.score_movements
  WHERE id = p_movement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El movimiento indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT score_epoch INTO v_current_epoch
  FROM public.competitions
  WHERE id = v_movement.competition_id;

  IF v_movement.score_epoch <> COALESCE(v_current_epoch, 0) THEN
    RAISE EXCEPTION 'El movimiento pertenece a una ronda reiniciada y ya no puede deshacerse.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_movement.undone THEN
    RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.score_movements
  SET undone = true,
      undone_at = timezone('utc'::text, now()),
      undone_by = v_uid
  WHERE id = p_movement_id
    AND undone = false
  RETURNING * INTO v_movement;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN v_movement;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Reinicio de puntuaciones con auditoría y nueva ronda
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reset_scores(p_competition_id UUID)
RETURNS public.competition_score_resets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_reset public.competition_score_resets%ROWTYPE;
  v_previous_sum BIGINT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(SUM(score), 0) INTO v_previous_sum
  FROM public.groups
  WHERE competition_id = p_competition_id;

  PERFORM 1
  FROM public.groups
  WHERE competition_id = p_competition_id
  FOR UPDATE;

  UPDATE public.competitions
  SET score_epoch = score_epoch + 1,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_competition_id
  RETURNING * INTO v_competition;

  UPDATE public.groups
  SET score = 0,
      updated_at = timezone('utc'::text, now())
  WHERE competition_id = p_competition_id;

  INSERT INTO public.competition_score_resets (
    competition_id,
    epoch_number,
    reset_by,
    previous_score_sum
  )
  VALUES (
    p_competition_id,
    v_competition.score_epoch,
    v_uid,
    v_previous_sum
  )
  RETURNING * INTO v_reset;

  RETURN v_reset;
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. Reordenamiento estático de grupos (display_order)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reorder_groups(
  p_competition_id UUID,
  p_group_ids UUID[]
)
RETURNS SETOF public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_total_groups INT;
  v_total_input INT;
  v_distinct_input INT;
  v_valid_input INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_group_ids IS NULL OR array_length(p_group_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'El orden de grupos no puede estar vacío.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*) INTO v_total_groups
  FROM public.groups
  WHERE competition_id = p_competition_id;

  IF v_total_groups <> array_length(p_group_ids, 1) THEN
    RAISE EXCEPTION 'El orden debe incluir todos los grupos de la competencia.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(p_group_ids) AS item(id) WHERE item.id IS NULL
  ) THEN
    RAISE EXCEPTION 'El orden contiene identificadores nulos.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT item.id) INTO v_distinct_input
  FROM unnest(p_group_ids) AS item(id);

  IF v_distinct_input <> array_length(p_group_ids, 1) THEN
    RAISE EXCEPTION 'El orden contiene grupos duplicados.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_valid_input
  FROM public.groups g
  JOIN unnest(p_group_ids) WITH ORDINALITY AS item(id, ord)
    ON item.id = g.id
  WHERE g.competition_id = p_competition_id;

  IF v_valid_input <> v_total_groups THEN
    RAISE EXCEPTION 'El orden incluye grupos que no pertenecen a la competencia.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.groups g
  SET display_order = item.ord,
      updated_at = timezone('utc'::text, now())
  FROM unnest(p_group_ids) WITH ORDINALITY AS item(id, ord)
  WHERE g.id = item.id
    AND g.competition_id = p_competition_id;

  RETURN QUERY
  SELECT *
  FROM public.groups
  WHERE competition_id = p_competition_id
  ORDER BY display_order ASC, name ASC;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. Publicación: numeración MAX+1 para permitir huecos por borrado
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_publish_competition_results(
  p_competition_id UUID,
  p_expected_publications INTEGER
)
RETURNS public.competition_result_publications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_existing_count INTEGER;
  v_next_number INTEGER;
  v_active_count INTEGER;
  v_published_at TIMESTAMPTZ;
  v_publication public.competition_result_publications%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_expected_publications IS NULL OR p_expected_publications < 0 THEN
    RAISE EXCEPTION 'El número esperado de publicaciones es inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*) INTO v_existing_count
  FROM public.competition_result_publications
  WHERE competition_id = p_competition_id;

  IF v_existing_count <> p_expected_publications THEN
    RAISE EXCEPTION 'La clasificación ya fue publicada o el historial cambió. Actualiza los datos antes de volver a publicar.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1
  FROM public.groups
  WHERE competition_id = p_competition_id
    AND is_active = true
  ORDER BY id
  FOR UPDATE;

  SELECT COUNT(*) INTO v_active_count
  FROM public.groups
  WHERE competition_id = p_competition_id
    AND is_active = true;

  IF v_active_count = 0 THEN
    RAISE EXCEPTION 'No hay grupos activos para publicar la clasificación.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(MAX(publication_number), 0) + 1 INTO v_next_number
  FROM public.competition_result_publications
  WHERE competition_id = p_competition_id;

  v_published_at := timezone('utc'::text, now());

  INSERT INTO public.competition_result_publications (
    competition_id,
    publication_number,
    results_count,
    published_by,
    published_at,
    created_at
  )
  VALUES (
    p_competition_id,
    v_next_number,
    v_active_count,
    v_uid,
    v_published_at,
    v_published_at
  )
  RETURNING * INTO v_publication;

  INSERT INTO public.competition_results (
    publication_id,
    competition_id,
    group_id,
    group_name,
    group_color,
    final_score,
    rank,
    is_tied,
    tied_with_group_ids,
    published_at,
    created_at
  )
  WITH ranked AS (
    SELECT
      g.id,
      g.name,
      g.color,
      g.score,
      RANK() OVER (ORDER BY g.score DESC)::INTEGER AS rank_position,
      COUNT(*) OVER (PARTITION BY g.score) AS tie_count
    FROM public.groups g
    WHERE g.competition_id = p_competition_id
      AND g.is_active = true
  )
  SELECT
    v_publication.id,
    p_competition_id,
    r.id,
    r.name,
    r.color,
    r.score,
    r.rank_position,
    r.tie_count > 1,
    ARRAY(
      SELECT other.id
      FROM ranked other
      WHERE other.score = r.score
        AND other.id <> r.id
      ORDER BY other.name ASC
    ),
    v_published_at,
    v_published_at
  FROM ranked r;

  RETURN v_publication;
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. Borrado autorizado de una versión (solo Superadmin, con bypass controlado)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_published_results_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.allow_publication_delete', true) = 'on'
     AND public.is_superadmin() THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Los resultados publicados son inmutables: no se permite % sobre public.%.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_competition_result_publication(
  p_publication_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_publication public.competition_result_publications%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin']::public.user_role[]
  );

  SELECT * INTO v_publication
  FROM public.competition_result_publications
  WHERE id = p_publication_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La publicación indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = v_publication.competition_id
  FOR UPDATE;

  PERFORM set_config('app.allow_publication_delete', 'on', true);

  DELETE FROM public.competition_results
  WHERE publication_id = p_publication_id;

  DELETE FROM public.competition_result_publications
  WHERE id = p_publication_id;

  PERFORM set_config('app.allow_publication_delete', '', true);

  UPDATE public.competition_display_state
  SET scene = 'scoreboard',
      ceremony_publication_id = NULL,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE competition_id = v_publication.competition_id
    AND ceremony_publication_id = p_publication_id;

  RETURN true;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. RPC de escena y contador sincronizado con hora del servidor
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_display_scene(
  p_competition_id UUID,
  p_scene TEXT,
  p_publication_id UUID DEFAULT NULL
)
RETURNS public.competition_display_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_scene IS NULL OR p_scene NOT IN ('scoreboard', 'ceremony') THEN
    RAISE EXCEPTION 'Escena de proyección inválida.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.competitions WHERE id = p_competition_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_scene = 'ceremony' THEN
    IF p_publication_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.competition_result_publications
      WHERE id = p_publication_id
        AND competition_id = p_competition_id
    ) THEN
      RAISE EXCEPTION 'La publicación oficial indicada no existe para esta competencia.'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  INSERT INTO public.competition_display_state (
    competition_id,
    scene,
    ceremony_publication_id,
    updated_by,
    updated_at
  )
  VALUES (
    p_competition_id,
    p_scene,
    CASE WHEN p_scene = 'ceremony' THEN p_publication_id ELSE NULL END,
    v_uid,
    timezone('utc'::text, now())
  )
  ON CONFLICT (competition_id) DO UPDATE
  SET scene = EXCLUDED.scene,
      ceremony_publication_id = EXCLUDED.ceremony_publication_id,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_state;

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_timer_action(
  p_competition_id UUID,
  p_action TEXT,
  p_minutes INTEGER DEFAULT NULL,
  p_seconds INTEGER DEFAULT NULL
)
RETURNS public.competition_display_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_total INT;
  v_remaining INT;
  v_new_remaining INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  PERFORM 1 FROM public.competitions WHERE id = p_competition_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.competition_display_state (competition_id)
  VALUES (p_competition_id)
  ON CONFLICT (competition_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.competition_display_state
  WHERE competition_id = p_competition_id
  FOR UPDATE;

  v_now := timezone('utc'::text, now());

  IF v_state.timer_status = 'running' THEN
    v_remaining := CASE
      WHEN v_state.timer_ends_at IS NULL THEN 0
      ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_state.timer_ends_at - v_now)))::INT)
    END;
  ELSE
    v_remaining := v_state.timer_remaining_seconds;
  END IF;

  IF p_action = 'start' THEN
    IF p_minutes IS NULL OR p_seconds IS NULL
       OR p_minutes < 0 OR p_seconds < 0 OR p_seconds > 59 THEN
      RAISE EXCEPTION 'Configura minutos y segundos válidos para el contador.'
        USING ERRCODE = '22023';
    END IF;

    v_total := (p_minutes * 60) + p_seconds;
    IF v_total <= 0 THEN
      RAISE EXCEPTION 'El tiempo configurado debe ser mayor que cero.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'running',
        timer_duration_seconds = v_total,
        timer_remaining_seconds = v_total,
        timer_ends_at = v_now + make_interval(secs => v_total),
        timer_show_minutes = (p_minutes > 0),
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'start',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'pause' THEN
    IF v_state.timer_status <> 'running' THEN
      RAISE EXCEPTION 'El contador no está en marcha.'
        USING ERRCODE = '22023';
    END IF;
    IF v_remaining <= 0 THEN
      RAISE EXCEPTION 'El contador ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'paused',
        timer_remaining_seconds = v_remaining,
        timer_ends_at = NULL,
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'pause',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'resume' THEN
    IF v_state.timer_status <> 'paused' THEN
      RAISE EXCEPTION 'El contador no está pausado.'
        USING ERRCODE = '22023';
    END IF;
    IF v_state.timer_remaining_seconds <= 0 THEN
      RAISE EXCEPTION 'El contador ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'running',
        timer_ends_at = v_now + make_interval(secs => v_state.timer_remaining_seconds),
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'resume',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'stop' THEN
    UPDATE public.competition_display_state
    SET timer_status = 'stopped',
        timer_remaining_seconds = 0,
        timer_ends_at = NULL,
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'stop',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'add_30' THEN
    IF v_state.timer_status NOT IN ('running', 'paused') OR v_remaining <= 0 THEN
      RAISE EXCEPTION 'El contador no está activo o ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    v_new_remaining := v_remaining + 30;

    IF v_state.timer_status = 'paused' THEN
      UPDATE public.competition_display_state
      SET timer_duration_seconds = timer_duration_seconds + 30,
          timer_remaining_seconds = v_new_remaining,
          timer_ends_at = NULL,
          timer_sequence = timer_sequence + 1,
          timer_last_action = 'add_30',
          updated_by = v_uid,
          updated_at = v_now
      WHERE competition_id = p_competition_id
      RETURNING * INTO v_state;
    ELSE
      UPDATE public.competition_display_state
      SET timer_duration_seconds = timer_duration_seconds + 30,
          timer_remaining_seconds = v_new_remaining,
          timer_ends_at = v_now + make_interval(secs => v_new_remaining),
          timer_sequence = timer_sequence + 1,
          timer_last_action = 'add_30',
          updated_by = v_uid,
          updated_at = v_now
      WHERE competition_id = p_competition_id
      RETURNING * INTO v_state;
    END IF;

  ELSE
    RAISE EXCEPTION 'Acción de contador no soportada: %.', p_action
      USING ERRCODE = '22023';
  END IF;

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_display_control_state(p_competition_id UUID)
RETURNS TABLE (
  competition_id UUID,
  scene TEXT,
  ceremony_publication_id UUID,
  timer_status TEXT,
  timer_duration_seconds INT,
  timer_remaining_seconds INT,
  timer_ends_at TIMESTAMPTZ,
  timer_show_minutes BOOLEAN,
  timer_sequence BIGINT,
  timer_last_action TEXT,
  updated_at TIMESTAMPTZ,
  server_now TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.id,
    COALESCE(s.scene, 'scoreboard'),
    s.ceremony_publication_id,
    COALESCE(s.timer_status, 'stopped'),
    COALESCE(s.timer_duration_seconds, 0),
    CASE
      WHEN COALESCE(s.timer_status, 'stopped') = 'running'
        AND s.timer_ends_at IS NOT NULL
        THEN GREATEST(
          0,
          CEIL(EXTRACT(EPOCH FROM (s.timer_ends_at - timezone('utc'::text, now()))))::INT
        )
      ELSE COALESCE(s.timer_remaining_seconds, 0)
    END,
    s.timer_ends_at,
    COALESCE(s.timer_show_minutes, false),
    COALESCE(s.timer_sequence, 0),
    s.timer_last_action,
    COALESCE(s.updated_at, c.updated_at),
    timezone('utc'::text, now())
  FROM public.competitions c
  LEFT JOIN public.competition_display_state s
    ON s.competition_id = c.id
  WHERE c.id = p_competition_id;
$$;

-- ------------------------------------------------------------------------------
-- 11. RLS, GRANTS y Realtime de las nuevas tablas
-- ------------------------------------------------------------------------------
ALTER TABLE public.competition_score_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_display_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "competition_score_resets_select_authenticated"
  ON public.competition_score_resets;
CREATE POLICY "competition_score_resets_select_authenticated"
  ON public.competition_score_resets FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_display_state_select_all"
  ON public.competition_display_state;
CREATE POLICY "competition_display_state_select_all"
  ON public.competition_display_state FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.competition_score_resets FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_score_resets TO authenticated;

REVOKE ALL ON TABLE public.competition_display_state FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_display_state TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_display_control_state(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_display_control_state(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_display_control_state(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_scores(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_reorder_groups(UUID, UUID[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_timer_action(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_competition_result_publication(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_reset_scores(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reorder_groups(UUID, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_timer_action(UUID, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_competition_result_publication(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.prevent_published_results_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_role_protection() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_delete_protection() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.competition_display_state REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_display_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_display_state;
  END IF;
END $$;

COMMIT;
