-- ==============================================================================
-- SCOREBOARD JUVENIL - ESQUEMA COMPLETO Y CONSOLIDADO PARA SUPABASE
-- PostgreSQL + RLS + 4 Roles Fijos + Realtime + Triggers de Sincronización
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TIPO ENUM DE ROLES (4 Roles Fijos)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('Superadmin', 'Admin', 'Helper', 'Observer');
  END IF;
END $$;

-- 3. TABLAS BASE
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role public.user_role NOT NULL DEFAULT 'Observer',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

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

-- 4. ÍNDICES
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

-- 5. FUNCIONES AUXILIARES DE SEGURIDAD
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role AS $$
DECLARE
  v_role public.user_role;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;

  RETURN COALESCE(v_role, 'Observer'::public.user_role);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.get_current_user_role() = 'Superadmin'::public.user_role;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin_or_superadmin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.get_current_user_role() IN ('Superadmin'::public.user_role, 'Admin'::public.user_role);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_record_scores()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.get_current_user_role() IN (
    'Superadmin'::public.user_role,
    'Admin'::public.user_role,
    'Helper'::public.user_role
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- 6. PROTECCIÓN CONTRA ESCALACIÓN DE PRIVILEGIOS
CREATE OR REPLACE FUNCTION public.enforce_profile_role_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS NULL OR v_caller_role != 'Superadmin'::public.user_role THEN
      RAISE EXCEPTION 'Acceso denegado: Solo los usuarios con rol Superadmin pueden modificar privilegios o roles de usuario.';
    END IF;
  END IF;

  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profile_role_protection ON public.profiles;
CREATE TRIGGER trg_profile_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_protection();

-- 7. TRIGGER: CREACIÓN AUTOMÁTICA DE PERFIL (auth.users -> public.profiles)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_count INT;
  v_initial_role public.user_role;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.profiles;
  IF v_count = 0 THEN
    v_initial_role := 'Superadmin'::public.user_role;
  ELSE
    v_initial_role := 'Observer'::public.user_role;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Usuario'), '@', 1)),
    v_initial_role
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      updated_at = timezone('utc'::text, now());

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 8. TRIGGER: SINCRONIZACIÓN ATÓMICA DE PUNTOS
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
    IF OLD.undone = true AND NEW.undone = true AND (OLD.undone_at IS NOT NULL AND NEW.undone_at != OLD.undone_at) THEN
      RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.';
    END IF;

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

-- 9. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_results ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "profiles_insert_superadmin" ON public.profiles;
CREATE POLICY "profiles_insert_superadmin"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (public.is_superadmin());

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_superadmin())
  WITH CHECK (auth.uid() = id OR public.is_superadmin());

DROP POLICY IF EXISTS "profiles_delete_superadmin" ON public.profiles;
CREATE POLICY "profiles_delete_superadmin"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- Competitions Policies
DROP POLICY IF EXISTS "competitions_select_all" ON public.competitions;
CREATE POLICY "competitions_select_all"
  ON public.competitions FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competitions_insert_admin" ON public.competitions;
CREATE POLICY "competitions_insert_admin"
  ON public.competitions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_superadmin());

DROP POLICY IF EXISTS "competitions_update_admin" ON public.competitions;
CREATE POLICY "competitions_update_admin"
  ON public.competitions FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());

DROP POLICY IF EXISTS "competitions_delete_superadmin" ON public.competitions;
CREATE POLICY "competitions_delete_superadmin"
  ON public.competitions FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- Groups Policies
DROP POLICY IF EXISTS "groups_select_all" ON public.groups;
CREATE POLICY "groups_select_all"
  ON public.groups FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "groups_insert_admin" ON public.groups;
CREATE POLICY "groups_insert_admin"
  ON public.groups FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_superadmin());

DROP POLICY IF EXISTS "groups_update_admin" ON public.groups;
CREATE POLICY "groups_update_admin"
  ON public.groups FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());

DROP POLICY IF EXISTS "groups_delete_admin" ON public.groups;
CREATE POLICY "groups_delete_admin"
  ON public.groups FOR DELETE
  TO authenticated
  USING (public.is_admin_or_superadmin());

-- Score Movements Policies
DROP POLICY IF EXISTS "score_movements_select_all" ON public.score_movements;
CREATE POLICY "score_movements_select_all"
  ON public.score_movements FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "score_movements_insert_authorized" ON public.score_movements;
CREATE POLICY "score_movements_insert_authorized"
  ON public.score_movements FOR INSERT
  TO authenticated
  WITH CHECK (
    public.can_record_scores()
    AND auth.uid() = created_by
  );

DROP POLICY IF EXISTS "score_movements_update_undo_admin" ON public.score_movements;
CREATE POLICY "score_movements_update_undo_admin"
  ON public.score_movements FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (
    public.is_admin_or_superadmin()
    AND undone_by = auth.uid()
  );

DROP POLICY IF EXISTS "score_movements_delete_superadmin" ON public.score_movements;
CREATE POLICY "score_movements_delete_superadmin"
  ON public.score_movements FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- Competition Results Policies
DROP POLICY IF EXISTS "competition_results_select_all" ON public.competition_results;
CREATE POLICY "competition_results_select_all"
  ON public.competition_results FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_results_modify_admin" ON public.competition_results;
CREATE POLICY "competition_results_modify_admin"
  ON public.competition_results FOR ALL
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());

-- 10. REALTIME PUBLICATION & REPLICA IDENTITY
ALTER TABLE public.competitions REPLICA IDENTITY FULL;
ALTER TABLE public.groups REPLICA IDENTITY FULL;
ALTER TABLE public.score_movements REPLICA IDENTITY FULL;
ALTER TABLE public.competition_results REPLICA IDENTITY FULL;

DO $$
BEGIN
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

-- ==============================================================================
-- 11. PERMISOS EXPLÍCITOS DE API (GRANTS) - Defensa en profundidad
-- Las políticas RLS siguen siendo la autoridad final sobre filas y operaciones.
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- profiles: sin acceso anónimo; usuarios autenticados sujetos a RLS
REVOKE ALL ON TABLE public.profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

-- competitions: lectura pública; mutaciones solo autenticados sujetos a RLS
REVOKE ALL ON TABLE public.competitions FROM anon;
GRANT SELECT ON TABLE public.competitions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competitions TO authenticated;

-- groups: lectura pública; mutaciones solo autenticados sujetos a RLS
REVOKE ALL ON TABLE public.groups FROM anon;
GRANT SELECT ON TABLE public.groups TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.groups TO authenticated;

-- score_movements: lectura pública; mutaciones solo autenticados sujetos a RLS
REVOKE ALL ON TABLE public.score_movements FROM anon;
GRANT SELECT ON TABLE public.score_movements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.score_movements TO authenticated;

-- competition_results: lectura pública; mutaciones solo autenticados sujetos a RLS
REVOKE ALL ON TABLE public.competition_results FROM anon;
GRANT SELECT ON TABLE public.competition_results TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competition_results TO authenticated;

-- Funciones auxiliares de RLS: ejecución solo para usuarios autenticados
REVOKE ALL ON FUNCTION public.get_current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_superadmin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin_or_superadmin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_record_scores() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_or_superadmin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_record_scores() TO authenticated;

-- Funciones de trigger: no deben ser invocables por la API (solo las ejecuta PostgreSQL)
REVOKE ALL ON FUNCTION public.enforce_profile_role_protection() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_group_score_from_movement() FROM PUBLIC, anon, authenticated;

-- Nota: authenticated NO tiene privilegios directos sobre auth.users ni service_role.
