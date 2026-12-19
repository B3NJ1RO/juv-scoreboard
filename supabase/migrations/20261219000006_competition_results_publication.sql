-- ==============================================================================
-- MIGRATION 006: Publicación inmutable de resultados y ceremonia de premiación
-- - Historial de publicaciones por competencia (versiones sucesivas).
-- - Copia inmutable de la clasificación con nombres/colores del momento.
-- - RPC transaccional con control optimista para evitar dobles publicaciones.
-- - La competencia sigue activa y puede recibir puntuaciones posteriores.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.competition_result_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  publication_number INT NOT NULL CHECK (publication_number >= 1),
  results_count INT NOT NULL CHECK (results_count >= 0),
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_competition_publication_number UNIQUE (competition_id, publication_number)
);

-- Migrar filas históricas (si existieran) a una primera publicación.
INSERT INTO public.competition_result_publications (
  competition_id,
  publication_number,
  results_count,
  published_by,
  published_at,
  created_at
)
SELECT
  cr.competition_id,
  1,
  COUNT(*)::INT,
  NULL,
  MIN(cr.published_at),
  MIN(cr.created_at)
FROM public.competition_results cr
GROUP BY cr.competition_id
ON CONFLICT (competition_id, publication_number) DO NOTHING;

ALTER TABLE public.competition_results
  ADD COLUMN IF NOT EXISTS publication_id UUID REFERENCES public.competition_result_publications(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS group_name TEXT,
  ADD COLUMN IF NOT EXISTS group_color TEXT;

UPDATE public.competition_results cr
SET publication_id = p.id
FROM public.competition_result_publications p
WHERE cr.publication_id IS NULL
  AND p.competition_id = cr.competition_id
  AND p.publication_number = 1;

UPDATE public.competition_results cr
SET group_name = COALESCE(cr.group_name, g.name, 'Grupo'),
    group_color = COALESCE(cr.group_color, g.color, '#6366f1')
FROM public.groups g
WHERE cr.group_id = g.id;

UPDATE public.competition_results
SET group_name = COALESCE(group_name, 'Grupo'),
    group_color = COALESCE(group_color, '#6366f1')
WHERE group_name IS NULL OR group_color IS NULL;

ALTER TABLE public.competition_results
  ALTER COLUMN publication_id SET NOT NULL,
  ALTER COLUMN group_name SET NOT NULL,
  ALTER COLUMN group_color SET NOT NULL;

ALTER TABLE public.competition_results
  DROP CONSTRAINT IF EXISTS uq_competition_group_result;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_result_publication_group'
  ) THEN
    ALTER TABLE public.competition_results
      ADD CONSTRAINT uq_result_publication_group UNIQUE (publication_id, group_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_result_publications_comp_number
  ON public.competition_result_publications (competition_id, publication_number DESC);
CREATE INDEX IF NOT EXISTS idx_competition_results_publication_rank
  ON public.competition_results (publication_id, rank ASC);

-- Inmutabilidad: ninguna actualización o borrado directo puede alterar una
-- copia publicada. Las nuevas publicaciones siempre insertan una nueva versión.
CREATE OR REPLACE FUNCTION public.prevent_published_results_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Los resultados publicados son inmutables: no se permite % sobre public.%.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_result_publications_immutable
  ON public.competition_result_publications;
CREATE TRIGGER trg_competition_result_publications_immutable
  BEFORE UPDATE OR DELETE ON public.competition_result_publications
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_published_results_mutation();

DROP TRIGGER IF EXISTS trg_competition_results_immutable
  ON public.competition_results;
CREATE TRIGGER trg_competition_results_immutable
  BEFORE UPDATE OR DELETE ON public.competition_results
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_published_results_mutation();

-- Publicación transaccional de la clasificación definitiva.
-- p_expected_publications funciona como control optimista: si otro operador ya
-- publicó (o la vista está desactualizada), rechaza la operación para evitar
-- publicaciones duplicadas accidentales.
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

  -- Serializa las publicaciones concurrentes de la misma competencia.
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

  -- Bloquea los grupos activos para tomar una instantánea consistente frente
  -- a movimientos de puntuación concurrentes.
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
    v_existing_count + 1,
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

-- Los resultados y su historial solo pueden escribirse mediante la RPC anterior.
DROP POLICY IF EXISTS "competition_results_modify_admin" ON public.competition_results;

ALTER TABLE public.competition_result_publications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "competition_result_publications_select_authenticated"
  ON public.competition_result_publications;
DROP POLICY IF EXISTS "competition_result_publications_select_all"
  ON public.competition_result_publications;
CREATE POLICY "competition_result_publications_select_all"
  ON public.competition_result_publications FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_results_select_all" ON public.competition_results;
CREATE POLICY "competition_results_select_all"
  ON public.competition_results FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.competition_result_publications FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_result_publications TO anon, authenticated;

REVOKE ALL ON TABLE public.competition_results FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_results TO anon, authenticated;

REVOKE ALL ON FUNCTION public.prevent_published_results_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) TO authenticated;

COMMIT;
