-- ==============================================================================
-- MIGRATION 013: Restaurar RBAC y arreglar firmas de funciones RPC
-- Roles: Superadmin, Admin, Helper pueden puntuar. Observer NO.
-- Arregla error 404: client_operation_id como TEXT (frontend envia string)
-- ==============================================================================

-- 1. Eliminar versiones existentes de las funciones
DROP FUNCTION IF EXISTS public.admin_record_score(UUID, INTEGER, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.admin_record_score(UUID, INTEGER, TEXT, TEXT);

DROP FUNCTION IF EXISTS public.admin_record_bulk_score(UUID, INTEGER, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_record_bulk_score(UUID, INTEGER, TEXT, UUID);
DROP FUNCTION IF EXISTS public.admin_record_bulk_score(UUID, INTEGER, TEXT);

DROP FUNCTION IF EXISTS public.admin_undo_score_movement(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_undo_score_movement(UUID, UUID);
DROP FUNCTION IF EXISTS public.admin_undo_score_movement(UUID);

-- 2. Recrear admin_record_score con client_operation_id como TEXT
-- (frontend envia string, se convierte a UUID internamente para la columna)
CREATE OR REPLACE FUNCTION public.admin_record_score(
  p_group_id UUID,
  p_points INTEGER,
  p_operation_type TEXT DEFAULT 'custom',
  p_reason TEXT DEFAULT NULL,
  p_client_operation_id TEXT DEFAULT NULL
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
  v_client_op_uuid UUID;
BEGIN
  -- Validacion de autenticacion y rol (Superadmin, Admin, Helper)
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin', 'Helper']::public.user_role[]
  );

  -- Convertir client_operation_id de TEXT a UUID si se proporciona
  IF p_client_operation_id IS NOT NULL THEN
    BEGIN
      v_client_op_uuid := p_client_operation_id::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_client_op_uuid := NULL;
    END;
  END IF;

  IF p_points IS NULL OR p_points = 0 THEN
    RAISE EXCEPTION 'La cantidad de puntos debe ser un entero distinto de cero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_operation_type IS NULL OR p_operation_type NOT IN ('quick', 'custom') THEN
    RAISE EXCEPTION 'Tipo de operación no permitido.'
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
    client_operation_id
  )
  VALUES (
    v_group.competition_id,
    v_group.id,
    p_points,
    p_operation_type,
    v_reason,
    v_uid,
    v_client_op_uuid
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;

-- 3. Recrear admin_record_bulk_score con client_operation_id como TEXT
CREATE OR REPLACE FUNCTION public.admin_record_bulk_score(
  p_competition_id UUID,
  p_points INTEGER,
  p_reason TEXT DEFAULT NULL,
  p_client_operation_id TEXT DEFAULT NULL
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
  v_client_op_uuid UUID;
BEGIN
  -- Validacion de autenticacion y rol
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin', 'Helper']::public.user_role[]
  );

  IF p_client_operation_id IS NOT NULL THEN
    BEGIN
      v_client_op_uuid := p_client_operation_id::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_client_op_uuid := NULL;
    END;
  END IF;

  IF p_points IS NULL OR p_points = 0 THEN
    RAISE EXCEPTION 'La cantidad de puntos debe ser un entero distinto de cero.'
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
    WHERE competition_id = p_competition_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'No hay grupos activos.'
      USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

  FOR v_group IN
    SELECT *
    FROM public.groups
    WHERE competition_id = p_competition_id AND is_active = true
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
      client_operation_id
    )
    VALUES (
      p_competition_id,
      v_group.id,
      p_points,
      'bulk',
      v_reason,
      v_uid,
      v_client_op_uuid
    )
    RETURNING * INTO v_movement;

    RETURN NEXT v_movement;
  END LOOP;

  RETURN;
END;
$$;

-- 4. Recrear admin_undo_score_movement con client_operation_id como TEXT
CREATE OR REPLACE FUNCTION public.admin_undo_score_movement(
  p_movement_id UUID,
  p_client_operation_id TEXT DEFAULT NULL
)
RETURNS public.score_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_movement public.score_movements%ROWTYPE;
  v_client_op_uuid UUID;
BEGIN
  -- Validacion de autenticacion y rol (Superadmin, Admin)
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_client_operation_id IS NOT NULL THEN
    BEGIN
      v_client_op_uuid := p_client_operation_id::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_client_op_uuid := NULL;
    END;
  END IF;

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
      undone_by = v_uid,
      undo_client_operation_id = v_client_op_uuid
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

-- 5. Permisos (solo authenticated, NO anon)
REVOKE ALL ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_undo_score_movement(UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_score_movement(UUID, TEXT) TO authenticated;

-- 6. Reafirmar que NO hay DML directo para anon (solo authenticated con RLS)
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;
GRANT SELECT ON TABLE public.score_movements TO anon, authenticated;
GRANT SELECT ON TABLE public.groups TO anon, authenticated;