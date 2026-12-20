-- ==============================================================================
-- MIGRATION 010: Idempotencia de operaciones offline (Etapa 8)
-- Permite reintentar movimientos en cola sin duplicarlos en el historial.
-- La clave de idempotencia la genera el cliente y se conserva en el servidor.
-- ==============================================================================

ALTER TABLE public.score_movements
  ADD COLUMN IF NOT EXISTS client_operation_id UUID,
  ADD COLUMN IF NOT EXISTS undo_client_operation_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_client_operation
  ON public.score_movements (client_operation_id, group_id)
  WHERE client_operation_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_undo_client_operation
  ON public.score_movements (undo_client_operation_id)
  WHERE undo_client_operation_id IS NOT NULL;

-- Se reemplazan las firmas anteriores para aceptar la clave de idempotencia
-- opcional; las llamadas existentes sin ella siguen funcionando por el DEFAULT.
DROP FUNCTION IF EXISTS public.admin_record_score(UUID, INTEGER, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_record_bulk_score(UUID, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.admin_undo_score_movement(UUID);

CREATE OR REPLACE FUNCTION public.admin_record_score(
  p_group_id UUID,
  p_points INTEGER,
  p_operation_type TEXT DEFAULT 'custom',
  p_reason TEXT DEFAULT NULL,
  p_client_operation_id UUID DEFAULT NULL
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

  -- Reintento idempotente: si la operación ya se aplicó, devuelve la fila
  -- existente siempre que los datos coincidan con la solicitud original.
  IF p_client_operation_id IS NOT NULL THEN
    SELECT * INTO v_movement
    FROM public.score_movements
    WHERE client_operation_id = p_client_operation_id
      AND group_id = v_group.id
    FOR UPDATE;

    IF FOUND THEN
      IF v_movement.points <> p_points
        OR v_movement.operation_type <> p_operation_type
        OR v_movement.created_by <> v_uid
        OR COALESCE(v_movement.reason, '') <> COALESCE(v_reason, '') THEN
        RAISE EXCEPTION 'El identificador de operación ya fue utilizado con datos distintos.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_movement;
    END IF;
  END IF;

  INSERT INTO public.score_movements (
    id,
    competition_id,
    group_id,
    points,
    operation_type,
    reason,
    created_by,
    client_operation_id
  )
  VALUES (
    COALESCE(p_client_operation_id, gen_random_uuid()),
    v_group.competition_id,
    v_group.id,
    p_points,
    p_operation_type,
    v_reason,
    v_uid,
    p_client_operation_id
  )
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_movement;

  IF NOT FOUND THEN
    IF p_client_operation_id IS NOT NULL THEN
      SELECT * INTO v_movement
      FROM public.score_movements
      WHERE client_operation_id = p_client_operation_id
        AND group_id = v_group.id;

      IF FOUND THEN
        RETURN v_movement;
      END IF;
    END IF;
    RAISE EXCEPTION 'No se pudo registrar el movimiento por conflicto de identificador.'
      USING ERRCODE = '23505';
  END IF;

  RETURN v_movement;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_bulk_score(
  p_competition_id UUID,
  p_points INTEGER,
  p_reason TEXT DEFAULT NULL,
  p_client_operation_id UUID DEFAULT NULL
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
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_competition.status <> 'active' THEN
    RAISE EXCEPTION 'La competencia no está activa.'
      USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

  IF p_client_operation_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.score_movements
      WHERE client_operation_id = p_client_operation_id
        AND (
          competition_id <> p_competition_id
          OR operation_type <> 'bulk'
          OR points <> p_points
          OR created_by <> v_uid
          OR COALESCE(reason, '') <> COALESCE(v_reason, '')
        )
    ) THEN
      RAISE EXCEPTION 'El identificador de operación ya fue utilizado con datos distintos.'
        USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.score_movements
      WHERE client_operation_id = p_client_operation_id
        AND competition_id = p_competition_id
    ) THEN
      RETURN QUERY
      SELECT *
      FROM public.score_movements
      WHERE client_operation_id = p_client_operation_id
        AND competition_id = p_competition_id
      ORDER BY created_at ASC, id ASC;
      RETURN;
    END IF;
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
      client_operation_id
    )
    VALUES (
      p_competition_id,
      v_group.id,
      p_points,
      'bulk',
      v_reason,
      v_uid,
      p_client_operation_id
    )
    RETURNING * INTO v_movement;

    RETURN NEXT v_movement;
  END LOOP;

  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_undo_score_movement(
  p_movement_id UUID,
  p_client_operation_id UUID DEFAULT NULL
)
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

  -- Reintento idempotente de una reversión ya confirmada por esta operación.
  IF p_client_operation_id IS NOT NULL
    AND v_movement.undo_client_operation_id = p_client_operation_id THEN
    RETURN v_movement;
  END IF;

  IF p_client_operation_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.score_movements
    WHERE undo_client_operation_id = p_client_operation_id
      AND id <> p_movement_id
  ) THEN
    RAISE EXCEPTION 'El identificador de operación ya fue utilizado para revertir otro movimiento.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_movement.undone THEN
    RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.score_movements
  SET undone = true,
      undone_at = timezone('utc'::text, now()),
      undone_by = v_uid,
      undo_client_operation_id = p_client_operation_id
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

REVOKE ALL ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_undo_score_movement(UUID, UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_score_movement(UUID, UUID) TO authenticated;

-- Reafirma que las tablas siguen sin DML directo para clientes autenticados.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;
GRANT SELECT ON TABLE public.score_movements TO anon, authenticated;
