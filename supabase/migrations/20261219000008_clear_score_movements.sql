-- Migración para añadir la función de borrado de historial completo de movimientos
-- Solo ejecutable por Superadmin autenticado.

CREATE OR REPLACE FUNCTION public.admin_clear_score_movements(p_competition_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_deleted_count INTEGER;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin']::public.user_role[]
  );

  PERFORM 1
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.score_movements
  WHERE competition_id = p_competition_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN v_deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_clear_score_movements(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_score_movements(UUID) TO authenticated;
