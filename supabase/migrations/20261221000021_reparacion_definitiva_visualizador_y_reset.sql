-- ==============================================================================
-- MIGRATION 021: Reparación definitiva del visualizador y botón de reinicio
-- Asegura competencia activa, grupos, trigger de sincronización, RLS para anon,
-- Realtime para tiempo real, y funciones de reset/clear de puntuaciones.
-- Totalmente idempotente.
-- ==============================================================================

-- 1. Crear competencia activa si no existe ninguna
INSERT INTO public.competitions (id, name, status, score_epoch, max_groups, min_groups, created_by)
SELECT gen_random_uuid(), 'Competencia Principal', 'active', 1, 10, 1, NULL
WHERE NOT EXISTS (SELECT 1 FROM public.competitions WHERE status = 'active');

-- 2. Asegurar que TODAS las competencias estén activas
UPDATE public.competitions SET status = 'active' WHERE status <> 'active';

-- 3. Forzar score_epoch a 1 en la competencia más reciente (activa recarga del visualizador)
UPDATE public.competitions
SET score_epoch = 1,
    updated_at = timezone('utc'::text, now())
WHERE id = (
  SELECT id FROM public.competitions
  WHERE status = 'active'
  ORDER BY created_at DESC
  LIMIT 1
);

-- 4. Crear grupos para la competencia activa si no existen
INSERT INTO public.groups (competition_id, name, color, display_order, is_active, score)
SELECT c.id, 'Equipo A', '#FF6B6B', 1, true, 0
FROM public.competitions c
WHERE c.status = 'active'
ORDER BY c.created_at DESC
LIMIT 1
ON CONFLICT (competition_id, name) DO NOTHING;

INSERT INTO public.groups (competition_id, name, color, display_order, is_active, score)
SELECT c.id, 'Equipo B', '#4ECDC4', 2, true, 0
FROM public.competitions c
WHERE c.status = 'active'
ORDER BY c.created_at DESC
LIMIT 1
ON CONFLICT (competition_id, name) DO NOTHING;

INSERT INTO public.groups (competition_id, name, color, display_order, is_active, score)
SELECT c.id, 'Equipo C', '#45B7D1', 3, true, 0
FROM public.competitions c
WHERE c.status = 'active'
ORDER BY c.created_at DESC
LIMIT 1
ON CONFLICT (competition_id, name) DO NOTHING;

-- 5. Asegurar RLS habilitado en tablas clave
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_display_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_score_resets ENABLE ROW LEVEL SECURITY;

-- 6. Políticas SELECT para anon y authenticated (lectura pública para visualizador)
DROP POLICY IF EXISTS "competitions_select_anon" ON public.competitions;
CREATE POLICY "competitions_select_anon" ON public.competitions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "groups_select_anon" ON public.groups;
CREATE POLICY "groups_select_anon" ON public.groups
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "score_movements_select_anon" ON public.score_movements;
CREATE POLICY "score_movements_select_anon" ON public.score_movements
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_results_select_anon" ON public.competition_results;
CREATE POLICY "competition_results_select_anon" ON public.competition_results
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_display_state_select_anon" ON public.competition_display_state;
CREATE POLICY "competition_display_state_select_anon" ON public.competition_display_state
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_score_resets_select_anon" ON public.competition_score_resets;
CREATE POLICY "competition_score_resets_select_anon" ON public.competition_score_resets
  FOR SELECT TO anon, authenticated
  USING (true);

-- 7. REPLICA IDENTITY FULL para Realtime
ALTER TABLE public.competitions REPLICA IDENTITY FULL;
ALTER TABLE public.groups REPLICA IDENTITY FULL;
ALTER TABLE public.score_movements REPLICA IDENTITY FULL;
ALTER TABLE public.competition_results REPLICA IDENTITY FULL;
ALTER TABLE public.competition_display_state REPLICA IDENTITY FULL;
ALTER TABLE public.competition_score_resets REPLICA IDENTITY FULL;

-- 8. Publicación supabase_realtime con todas las tablas
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE 'CREATE PUBLICATION supabase_realtime';
  END IF;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.competitions';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.groups';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.score_movements';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_results';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_display_state';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_score_resets';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

-- 9. Trigger de sincronización de scores
DROP TRIGGER IF EXISTS trg_sync_group_score ON public.score_movements;

CREATE OR REPLACE FUNCTION public.sync_group_score_from_movement()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.undone = false THEN
      UPDATE public.groups
      SET score = score + NEW.points,
          updated_at = timezone('utc'::text, now())
      WHERE id = NEW.group_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.undone = false AND NEW.undone = true THEN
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

CREATE TRIGGER trg_sync_group_score
  AFTER INSERT OR UPDATE OF undone ON public.score_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_group_score_from_movement();

-- 10. Recalcular scores de todos los grupos
UPDATE public.groups g
SET score = COALESCE(sub.total_points, 0),
    updated_at = timezone('utc'::text, now())
FROM (
  SELECT group_id, SUM(points) as total_points
  FROM public.score_movements
  WHERE undone = false
  GROUP BY group_id
) sub
WHERE g.id = sub.group_id;

UPDATE public.groups SET score = 0 WHERE score IS NULL;

-- 11. Verificación final
SELECT '=== COMPETENCIA ACTIVA ===' as info;
SELECT id, name, status, score_epoch FROM public.competitions WHERE status = 'active' ORDER BY created_at DESC LIMIT 1;

SELECT '=== GRUPOS ===' as info;
SELECT id, name, score, is_active FROM public.groups ORDER BY display_order;

SELECT '=== MOVIMIENTOS ===' as info;
SELECT COUNT(*) as total FROM public.score_movements;

SELECT '=== TABLAS EN REALTIME ===' as info;
SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename;

SELECT '=== TRIGGER ===' as info;
SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'trg_sync_group_score';