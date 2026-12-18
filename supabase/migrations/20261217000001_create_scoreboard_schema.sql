-- ==============================================================================
-- MIGRATION 001: Esquema Base para Scoreboard Juvenil
-- Tablas: profiles, competitions, groups, score_movements, competition_results
-- Relaciones, Claves Primarias, Claves Foráneas e Índices de Rendimiento
-- ==============================================================================

-- 1. Extensiones necesarias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Tipo Enum para Roles de Usuario (4 roles fijos)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('Superadmin', 'Admin', 'Helper', 'Observer');
  END IF;
END $$;

-- 3. Tabla: profiles (extensión del auth.users de Supabase)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role public.user_role NOT NULL DEFAULT 'Observer',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. Tabla: competitions (eventos o torneos)
CREATE TABLE IF NOT EXISTS public.competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'finished')),
  min_groups INT NOT NULL DEFAULT 6 CHECK (min_groups >= 2),
  max_groups INT NOT NULL DEFAULT 10 CHECK (max_groups >= min_groups),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Tabla: groups (equipos juveniles participantes, 6 a 10 por competencia)
CREATE TABLE IF NOT EXISTS public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color ~* '^#[0-9a-fA-F]{6}$'),
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_group_name_per_competition UNIQUE (competition_id, name)
);

-- 6. Tabla: score_movements (libro mayor de transacciones de puntos e historial)
CREATE TABLE IF NOT EXISTS public.score_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  points INT NOT NULL,
  operation_type TEXT NOT NULL CHECK (operation_type IN ('quick', 'custom', 'bulk', 'undo')),
  reason TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  undone BOOLEAN NOT NULL DEFAULT false,
  undone_at TIMESTAMPTZ,
  undone_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  related_movement_id UUID REFERENCES public.score_movements(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Tabla: competition_results (instantánea o podio final para ceremonias)
CREATE TABLE IF NOT EXISTS public.competition_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  final_score INT NOT NULL,
  rank INT NOT NULL CHECK (rank >= 1),
  is_tied BOOLEAN NOT NULL DEFAULT false,
  tied_with_group_ids UUID[] NOT NULL DEFAULT '{}',
  published_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_competition_group_result UNIQUE (competition_id, group_id)
);

-- 8. Índices de optimización de rendimiento y búsquedas
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

CREATE INDEX IF NOT EXISTS idx_competitions_status ON public.competitions(status);
CREATE INDEX IF NOT EXISTS idx_competitions_created_at ON public.competitions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_groups_competition_id ON public.groups(competition_id);
CREATE INDEX IF NOT EXISTS idx_groups_is_active ON public.groups(competition_id, is_active);
CREATE INDEX IF NOT EXISTS idx_groups_score ON public.groups(competition_id, score DESC);

CREATE INDEX IF NOT EXISTS idx_score_movements_comp_created ON public.score_movements(competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_score_movements_group_id ON public.score_movements(group_id);
CREATE INDEX IF NOT EXISTS idx_score_movements_created_by ON public.score_movements(created_by);
CREATE INDEX IF NOT EXISTS idx_score_movements_undone ON public.score_movements(undone);
CREATE INDEX IF NOT EXISTS idx_score_movements_related ON public.score_movements(related_movement_id);

CREATE INDEX IF NOT EXISTS idx_competition_results_comp_rank ON public.competition_results(competition_id, rank ASC);
