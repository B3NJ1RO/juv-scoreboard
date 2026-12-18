-- ==============================================================================
-- SEED: Datos iniciales idempotentes para Scoreboard Juvenil
-- Ejecutar en el SQL Editor DESPUÉS de supabase/schema.sql
-- Crea 1 competencia activa y 6 grupos (mínimo permitido: 6, máximo: 10).
-- Seguro de ejecutar varias veces (ON CONFLICT DO NOTHING).
-- ==============================================================================

INSERT INTO public.competitions (
  id, name, description, status, min_groups, max_groups
)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Cena de Gala Juvenil',
  'Competencia juvenil en vivo - Edición inicial',
  'active',
  6,
  10
)
ON CONFLICT DO NOTHING;

INSERT INTO public.groups (
  id, competition_id, name, color, is_active, display_order, score
)
VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'Fénix Radiante',     '#f97316', true, 1, 0),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'Titanes Azules',     '#3b82f6', true, 2, 0),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', 'Leones Dorados',     '#eab308', true, 3, 0),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111111', 'Espartanos Verdes',  '#22c55e', true, 4, 0),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111111', 'Gladiadores Rubí',   '#ef4444', true, 5, 0),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111111', 'Centellas Violeta',  '#8b5cf6', true, 6, 0)
ON CONFLICT DO NOTHING;
