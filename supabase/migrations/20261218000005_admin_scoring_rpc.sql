-- ==============================================================================
-- MIGRATION 005: Administración de Puntuación y Grupos (RPC transaccionales)
-- Validación de rol/perfil activo en servidor, bloqueo de concurrencia y
-- revocación de escrituras directas sobre groups y score_movements.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.require_active_operator(p_roles public.user_role[])
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_role public.user_role;
  v_is_active BOOLEAN;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada para realizar esta operación.'
      USING ERRCODE = '42501';
  END IF;

  SELECT role, is_active
    INTO v_role, v_is_active
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_is_active, false) THEN
    RAISE EXCEPTION 'El perfil del operador no existe o está desactivado.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (v_role = ANY (p_roles)) THEN
    RAISE EXCEPTION 'El rol % no tiene permiso para realizar esta operación.', v_role
      USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END;
$$;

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
    created_by
  )
  VALUES (
    v_group.competition_id,
    v_group.id,
    p_points,
    p_operation_type,
    v_reason,
    v_uid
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
      created_by
    )
    VALUES (
      p_competition_id,
      v_group.id,
      p_points,
      'bulk',
      v_reason,
      v_uid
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

CREATE OR REPLACE FUNCTION public.admin_create_group(
  p_competition_id UUID,
  p_name TEXT,
  p_color TEXT
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_name TEXT;
  v_color TEXT;
  v_count INTEGER;
  v_next_order INTEGER;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  v_name := btrim(COALESCE(p_name, ''));
  v_color := btrim(COALESCE(p_color, ''));

  IF v_name = '' OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre del grupo es obligatorio y no puede superar 80 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  IF v_color !~* '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'El color del grupo debe tener formato hexadecimal #RRGGBB.'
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

  SELECT COUNT(*) INTO v_count
  FROM public.groups
  WHERE competition_id = p_competition_id;

  IF v_count >= v_competition.max_groups THEN
    RAISE EXCEPTION 'No se pueden crear más de % grupos en esta competencia.', v_competition.max_groups
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.groups
    WHERE competition_id = p_competition_id
      AND lower(name) = lower(v_name)
  ) THEN
    RAISE EXCEPTION 'Ya existe un grupo con ese nombre en la competencia.'
      USING ERRCODE = '23505';
  END IF;

  SELECT COALESCE(MAX(display_order), 0) + 1 INTO v_next_order
  FROM public.groups
  WHERE competition_id = p_competition_id;

  INSERT INTO public.groups (
    competition_id,
    name,
    color,
    display_order
  )
  VALUES (
    p_competition_id,
    v_name,
    v_color,
    v_next_order
  )
  RETURNING * INTO v_group;

  RETURN v_group;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_group(
  p_group_id UUID,
  p_name TEXT,
  p_color TEXT,
  p_is_active BOOLEAN
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition_id UUID;
  v_group public.groups%ROWTYPE;
  v_name TEXT;
  v_color TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  v_name := btrim(COALESCE(p_name, ''));
  v_color := btrim(COALESCE(p_color, ''));

  IF v_name = '' OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre del grupo es obligatorio y no puede superar 80 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  IF v_color !~* '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'El color del grupo debe tener formato hexadecimal #RRGGBB.'
      USING ERRCODE = '22023';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'El estado activo del grupo es obligatorio.'
      USING ERRCODE = '22023';
  END IF;

  SELECT competition_id INTO v_competition_id
  FROM public.groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = v_competition_id
  FOR UPDATE;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.groups
    WHERE competition_id = v_competition_id
      AND lower(name) = lower(v_name)
      AND id <> p_group_id
  ) THEN
    RAISE EXCEPTION 'Ya existe otro grupo con ese nombre en la competencia.'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.groups
  SET name = v_name,
      color = v_color,
      is_active = p_is_active,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_group_id
  RETURNING * INTO v_group;

  RETURN v_group;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_group(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition_id UUID;
  v_competition public.competitions%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_count INTEGER;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  SELECT competition_id INTO v_competition_id
  FROM public.groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = v_competition_id
  FOR UPDATE;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.groups
  WHERE competition_id = v_competition.id;

  IF v_count <= v_competition.min_groups THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo: la competencia debe conservar al menos % grupos.', v_competition.min_groups
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.score_movements
    WHERE group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo porque tiene movimientos de puntuación asociados.'
      USING ERRCODE = '23503';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.competition_results
    WHERE group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo porque tiene resultados de competencia asociados.'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.groups
  WHERE id = p_group_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.require_active_operator(public.user_role[]) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_undo_score_movement(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_group(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_group(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_group(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_score_movement(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_group(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_group(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_group(UUID) TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;
REVOKE ALL ON TABLE public.groups FROM anon;
REVOKE ALL ON TABLE public.score_movements FROM anon;
GRANT SELECT ON TABLE public.groups TO anon, authenticated;
GRANT SELECT ON TABLE public.score_movements TO anon, authenticated;
