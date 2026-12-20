-- ==============================================================================
-- MIGRATION 019: Asegurar competencia activa y grupos para visualizador
-- Crea competencia activa y grupos si no existen, para que /display tenga datos.
-- Totalmente idempotente.
-- ==============================================================================

-- 1. Crear competencia activa si no existe ninguna
INSERT INTO public.competitions (id, name, status, score_epoch, max_groups, min_groups, created_by)
SELECT gen_random_uuid(), 'Competencia Principal', 'active', 0, 10, 1, NULL
WHERE NOT EXISTS (SELECT 1 FROM public.competitions WHERE status = 'active');

-- 2. Asegurar que todas las competencias tengan status activo
UPDATE public.competitions SET status = 'active' WHERE status <> 'active';

-- 3. Obtener el ID de la competencia activa (la más reciente)
-- 4. Crear grupos si no existen para la competencia activa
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

-- 5. Crear grupos adicionales si no hay ninguno (para que el visualizador tenga algo que mostrar)
INSERT INTO public.groups (competition_id, name, color, display_order, is_active, score)
SELECT c.id, 'Equipo C', '#45B7D1', 3, true, 0
FROM public.competitions c
WHERE c.status = 'active'
ORDER BY c.created_at DESC
LIMIT 1
ON CONFLICT (competition_id, name) DO NOTHING;

-- 6. Recrear trigger de sincronización de scores (por si acaso)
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

-- 7. Recalcular scores de todos los grupos basados en movimientos existentes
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

-- 8. Verificación final
SELECT '=== COMPETENCIAS ===' as info;
SELECT id, name, status FROM public.competitions ORDER BY created_at DESC;

SELECT '=== GRUPOS ===' as info;
SELECT id, competition_id, name, score, is_active FROM public.groups ORDER BY display_order;

SELECT '=== MOVIMIENTOS ===' as info;
SELECT COUNT(*) as total FROM public.score_movements;

SELECT '=== TRIGGER ===' as info;
SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'trg_sync_group_score';