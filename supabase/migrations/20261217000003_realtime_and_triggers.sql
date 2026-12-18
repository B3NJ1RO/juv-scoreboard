-- ==============================================================================
-- MIGRATION 003: Configuración Realtime y Sincronización Automática de Puntuaciones
-- Publicación Realtime para transmisiones simultáneas WebSocket
-- Sincronización atómica de grupos.score al insertar o revertir score_movements
-- ==============================================================================

-- 1. Configurar REPLICA IDENTITY FULL para capturar estados previos en Realtime
ALTER TABLE public.competitions REPLICA IDENTITY FULL;
ALTER TABLE public.groups REPLICA IDENTITY FULL;
ALTER TABLE public.score_movements REPLICA IDENTITY FULL;
ALTER TABLE public.competition_results REPLICA IDENTITY FULL;

-- 2. Habilitar tablas en la publicación supabase_realtime
DO $$
BEGIN
  -- Verificar y agregar cada tabla a la publicación de realtime si no estuviese ya incluida
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'competitions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competitions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'groups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.groups;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'score_movements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.score_movements;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'competition_results'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_results;
  END IF;
END $$;

-- 3. Trigger para Sincronización Atómica del Marcador de Grupo
-- Al insertar un movimiento o anularlo (undone), el score acumulado del grupo se actualiza de inmediato.
CREATE OR REPLACE FUNCTION public.sync_group_score_from_movement()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Al insertar un movimiento válido (no deshecho), sumamos los puntos al grupo
    IF NEW.undone = false THEN
      UPDATE public.groups
      SET score = score + NEW.points,
          updated_at = timezone('utc'::text, now())
      WHERE id = NEW.group_id;
    END IF;
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    -- Validación de doble reversión: no se puede anular dos veces un movimiento
    IF OLD.undone = true AND NEW.undone = true AND (OLD.undone_at IS NOT NULL AND NEW.undone_at != OLD.undone_at) THEN
      RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.';
    END IF;

    -- Transición: activo -> deshecho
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

DROP TRIGGER IF EXISTS trg_sync_group_score ON public.score_movements;
CREATE TRIGGER trg_sync_group_score
  AFTER INSERT OR UPDATE OF undone ON public.score_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_group_score_from_movement();
