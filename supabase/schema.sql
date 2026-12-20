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
  client_operation_id UUID,
  undo_client_operation_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Etapa 8: claves de idempotencia para reintentos offline sin duplicados.
CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_client_operation
  ON public.score_movements (client_operation_id, group_id)
  WHERE client_operation_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_score_movements_undo_client_operation
  ON public.score_movements (undo_client_operation_id)
  WHERE undo_client_operation_id IS NOT NULL;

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

CREATE TABLE IF NOT EXISTS public.competition_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL REFERENCES public.competition_result_publications(id) ON DELETE CASCADE,
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL,
  group_color TEXT NOT NULL,
  final_score INT NOT NULL,
  rank INT NOT NULL CHECK (rank >= 1),
  is_tied BOOLEAN NOT NULL DEFAULT false,
  tied_with_group_ids UUID[] NOT NULL DEFAULT '{}',
  published_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_result_publication_group UNIQUE (publication_id, group_id)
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
CREATE INDEX IF NOT EXISTS idx_result_publications_comp_number ON public.competition_result_publications(competition_id, publication_number DESC);
CREATE INDEX IF NOT EXISTS idx_competition_results_publication_rank ON public.competition_results(publication_id, rank ASC);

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

CREATE OR REPLACE FUNCTION public.enforce_profile_delete_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_remaining_superadmins INT;
BEGIN
  IF OLD.role = 'Superadmin'::public.user_role AND OLD.is_active = true THEN
    SELECT COUNT(*) INTO v_remaining_superadmins
    FROM public.profiles
    WHERE role = 'Superadmin'::public.user_role
      AND is_active = true
      AND id <> OLD.id;

    IF v_remaining_superadmins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Superadmin activo en el sistema.';
    END IF;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profile_role_protection ON public.profiles;
CREATE TRIGGER trg_profile_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_protection();

DROP TRIGGER IF EXISTS trg_profile_delete_protection ON public.profiles;
CREATE TRIGGER trg_profile_delete_protection
  BEFORE DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_delete_protection();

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

-- 8.0. INMUTABILIDAD DE RESULTADOS PUBLICADOS (ETAPA 7)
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

-- ==============================================================================
-- 8.1. RPC TRANSACCIONALES DE ADMINISTRACIÓN (ETAPA 5)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.require_active_operator(p_roles public.user_role[])
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_role public.user_role;
  v_is_active BOOLEAN;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada para realizar esta operación.'
      USING ERRCODE = '42501';
  END IF;

  SELECT role, is_active INTO v_role, v_is_active
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR NOT COALESCE(v_is_active, false) THEN
    RAISE EXCEPTION 'El perfil del operador no existe o está desactivado.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (v_role = ANY (p_roles)) THEN
    RAISE EXCEPTION 'El rol % no tiene permiso para realizar esta operación.', v_role
      USING ERRCODE = '42501';
  END IF;

  RETURN v_uid;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.admin_create_group(
  p_competition_id UUID,
  p_name TEXT,
  p_color TEXT
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_name TEXT;
  v_color TEXT;
  v_count INTEGER;
  v_next_order INTEGER;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  v_name := btrim(COALESCE(p_name, ''));
  v_color := btrim(COALESCE(p_color, ''));

  IF v_name = '' OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre del grupo es obligatorio y no puede superar 80 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  IF v_color !~* '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'El color del grupo debe tener formato hexadecimal #RRGGBB.'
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

  SELECT COUNT(*) INTO v_count
  FROM public.groups
  WHERE competition_id = p_competition_id;

  IF v_count >= v_competition.max_groups THEN
    RAISE EXCEPTION 'No se pueden crear más de % grupos en esta competencia.', v_competition.max_groups
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.groups
    WHERE competition_id = p_competition_id
      AND lower(name) = lower(v_name)
  ) THEN
    RAISE EXCEPTION 'Ya existe un grupo con ese nombre en la competencia.'
      USING ERRCODE = '23505';
  END IF;

  SELECT COALESCE(MAX(display_order), 0) + 1 INTO v_next_order
  FROM public.groups
  WHERE competition_id = p_competition_id;

  INSERT INTO public.groups (competition_id, name, color, display_order)
  VALUES (p_competition_id, v_name, v_color, v_next_order)
  RETURNING * INTO v_group;

  RETURN v_group;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_group(
  p_group_id UUID,
  p_name TEXT,
  p_color TEXT,
  p_is_active BOOLEAN
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition_id UUID;
  v_group public.groups%ROWTYPE;
  v_name TEXT;
  v_color TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  v_name := btrim(COALESCE(p_name, ''));
  v_color := btrim(COALESCE(p_color, ''));

  IF v_name = '' OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre del grupo es obligatorio y no puede superar 80 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  IF v_color !~* '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'El color del grupo debe tener formato hexadecimal #RRGGBB.'
      USING ERRCODE = '22023';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'El estado activo del grupo es obligatorio.'
      USING ERRCODE = '22023';
  END IF;

  SELECT competition_id INTO v_competition_id
  FROM public.groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = v_competition_id
  FOR UPDATE;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.groups
    WHERE competition_id = v_competition_id
      AND lower(name) = lower(v_name)
      AND id <> p_group_id
  ) THEN
    RAISE EXCEPTION 'Ya existe otro grupo con ese nombre en la competencia.'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.groups
  SET name = v_name,
      color = v_color,
      is_active = p_is_active,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_group_id
  RETURNING * INTO v_group;

  RETURN v_group;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_group(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_competition_id UUID;
  v_count INTEGER;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  SELECT competition_id INTO v_competition_id
  FROM public.groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = v_competition_id
  FOR UPDATE;

  SELECT * INTO v_group
  FROM public.groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El grupo indicado no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.groups
  WHERE competition_id = v_competition.id;

  IF v_count <= v_competition.min_groups THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo: la competencia debe conservar al menos % grupos.', v_competition.min_groups
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.score_movements
    WHERE group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo porque tiene movimientos de puntuación asociados.'
      USING ERRCODE = '23503';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.competition_results
    WHERE group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar el grupo porque tiene resultados de competencia asociados.'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.groups
  WHERE id = p_group_id;

  RETURN true;
END;
$$;

-- ==============================================================================
-- 8.2. PUBLICACIÓN INMUTABLE DE RESULTADOS (ETAPA 7)
-- ==============================================================================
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

REVOKE ALL ON FUNCTION public.require_active_operator(public.user_role[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_undo_score_movement(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_group(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_group(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_group(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_record_score(UUID, INTEGER, TEXT, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_bulk_score(UUID, INTEGER, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_undo_score_movement(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_group(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_group(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_group(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_competition_results(UUID, INTEGER) TO authenticated;

-- 9. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_result_publications ENABLE ROW LEVEL SECURITY;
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

-- Competition Result Publications Policies (lectura pública de metadatos;
-- escrituras solo mediante la RPC de publicación)
DROP POLICY IF EXISTS "competition_result_publications_select_authenticated"
  ON public.competition_result_publications;
DROP POLICY IF EXISTS "competition_result_publications_select_all"
  ON public.competition_result_publications;
CREATE POLICY "competition_result_publications_select_all"
  ON public.competition_result_publications FOR SELECT
  TO anon, authenticated
  USING (true);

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

-- groups: lectura pública; mutaciones solo mediante RPC administrativas
REVOKE ALL ON TABLE public.groups FROM anon;
GRANT SELECT ON TABLE public.groups TO anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.groups FROM authenticated;
GRANT SELECT ON TABLE public.groups TO authenticated;

-- score_movements: lectura pública; mutaciones solo mediante RPC administrativas
REVOKE ALL ON TABLE public.score_movements FROM anon;
GRANT SELECT ON TABLE public.score_movements TO anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.score_movements FROM authenticated;
GRANT SELECT ON TABLE public.score_movements TO authenticated;

-- Competition Results & Publications: lectura pública de resultados;
-- historial de publicaciones solo autenticado; escrituras solo vía RPC.
REVOKE ALL ON TABLE public.competition_result_publications FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_result_publications TO anon, authenticated;

REVOKE ALL ON TABLE public.competition_results FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_results TO anon, authenticated;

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
REVOKE ALL ON FUNCTION public.enforce_profile_delete_protection() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_group_score_from_movement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_published_results_mutation() FROM PUBLIC, anon, authenticated;

-- Nota: authenticated NO tiene privilegios directos sobre auth.users ni service_role.
-- ==============================================================================
-- ==============================================================================
-- MIGRATION 007: Control de proyección, ceremonia compartida, contador,
-- reinicio auditable de puntuaciones, orden de grupos y borrado de versiones
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Rondas / reinicio auditable de puntuaciones
-- ------------------------------------------------------------------------------
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS score_epoch INT NOT NULL DEFAULT 0;

ALTER TABLE public.score_movements
  ADD COLUMN IF NOT EXISTS score_epoch INT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_competitions_score_epoch'
  ) THEN
    ALTER TABLE public.competitions
      ADD CONSTRAINT chk_competitions_score_epoch CHECK (score_epoch >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_score_movements_score_epoch'
  ) THEN
    ALTER TABLE public.score_movements
      ADD CONSTRAINT chk_score_movements_score_epoch CHECK (score_epoch >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.competition_score_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  epoch_number INT NOT NULL CHECK (epoch_number >= 1),
  reset_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reset_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  previous_score_sum BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT uq_competition_reset_epoch UNIQUE (competition_id, epoch_number)
);

CREATE INDEX IF NOT EXISTS idx_score_resets_comp_at
  ON public.competition_score_resets (competition_id, reset_at DESC);
CREATE INDEX IF NOT EXISTS idx_score_movements_epoch
  ON public.score_movements (competition_id, score_epoch, undone);

-- ------------------------------------------------------------------------------
-- 2. Estado de proyección y contador compartido
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competition_display_state (
  competition_id UUID PRIMARY KEY REFERENCES public.competitions(id) ON DELETE CASCADE,
  scene TEXT NOT NULL DEFAULT 'scoreboard' CHECK (scene IN ('scoreboard', 'ceremony')),
  ceremony_publication_id UUID REFERENCES public.competition_result_publications(id) ON DELETE SET NULL,
  timer_status TEXT NOT NULL DEFAULT 'stopped' CHECK (timer_status IN ('stopped', 'running', 'paused')),
  timer_duration_seconds INT NOT NULL DEFAULT 0 CHECK (timer_duration_seconds >= 0),
  timer_remaining_seconds INT NOT NULL DEFAULT 0 CHECK (timer_remaining_seconds >= 0),
  timer_ends_at TIMESTAMPTZ,
  timer_show_minutes BOOLEAN NOT NULL DEFAULT false,
  timer_sequence BIGINT NOT NULL DEFAULT 0,
  timer_last_action TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ------------------------------------------------------------------------------
-- 3. Perfil: proteger al menos un Superadmin activo
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_role_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_role public.user_role;
  v_remaining_superadmins INT;
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- El servicio de servidor (Edge Function verificada) puede asignar roles.
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
       AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      SELECT role INTO v_caller_role
      FROM public.profiles
      WHERE id = auth.uid();

      IF v_caller_role IS NULL OR v_caller_role <> 'Superadmin'::public.user_role THEN
        RAISE EXCEPTION 'Acceso denegado: Solo los usuarios con rol Superadmin pueden modificar privilegios o roles de usuario.';
      END IF;
    END IF;
  END IF;

  IF OLD.role = 'Superadmin'::public.user_role
     AND OLD.is_active = true
     AND (NEW.role <> 'Superadmin'::public.user_role OR NEW.is_active = false) THEN
    SELECT COUNT(*) INTO v_remaining_superadmins
    FROM public.profiles
    WHERE role = 'Superadmin'::public.user_role
      AND is_active = true
      AND id <> OLD.id;

    IF v_remaining_superadmins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Superadmin activo en el sistema.';
    END IF;
  END IF;

  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.enforce_profile_delete_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_remaining_superadmins INT;
BEGIN
  IF OLD.role = 'Superadmin'::public.user_role AND OLD.is_active = true THEN
    SELECT COUNT(*) INTO v_remaining_superadmins
    FROM public.profiles
    WHERE role = 'Superadmin'::public.user_role
      AND is_active = true
      AND id <> OLD.id;

    IF v_remaining_superadmins = 0 THEN
      RAISE EXCEPTION 'Debe permanecer al menos un Superadmin activo en el sistema.';
    END IF;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profile_role_protection ON public.profiles;
CREATE TRIGGER trg_profile_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_protection();

DROP TRIGGER IF EXISTS trg_profile_delete_protection ON public.profiles;
CREATE TRIGGER trg_profile_delete_protection
  BEFORE DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_delete_protection();

-- ------------------------------------------------------------------------------
-- 4. Sincronización de puntajes respetando la ronda vigente
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_group_score_from_movement()
RETURNS TRIGGER AS $$
DECLARE
  v_current_epoch INT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT score_epoch INTO v_current_epoch
    FROM public.competitions
    WHERE id = NEW.competition_id;

    IF NEW.undone = false AND NEW.score_epoch = COALESCE(v_current_epoch, 0) THEN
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

    SELECT score_epoch INTO v_current_epoch
    FROM public.competitions
    WHERE id = NEW.competition_id;

    IF OLD.undone = false AND NEW.undone = true AND NEW.score_epoch = COALESCE(v_current_epoch, 0) THEN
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

-- ------------------------------------------------------------------------------
-- 5. RPC de movimientos: guardan la ronda actual y bloquean reversión de rondas
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_score(
  p_group_id UUID,
  p_points INTEGER,
  p_operation_type TEXT DEFAULT 'custom',
  p_reason TEXT DEFAULT NULL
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

  INSERT INTO public.score_movements (
    competition_id,
    group_id,
    points,
    operation_type,
    reason,
    created_by,
    score_epoch
  )
  VALUES (
    v_group.competition_id,
    v_group.id,
    p_points,
    p_operation_type,
    v_reason,
    v_uid,
    v_competition.score_epoch
  )
  RETURNING * INTO v_movement;

  RETURN v_movement;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_record_bulk_score(
  p_competition_id UUID,
  p_points INTEGER,
  p_reason TEXT DEFAULT NULL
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
    WHERE competition_id = p_competition_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'No hay grupos activos para aplicar la puntuación global.'
      USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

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
      score_epoch
    )
    VALUES (
      p_competition_id,
      v_group.id,
      p_points,
      'bulk',
      v_reason,
      v_uid,
      v_competition.score_epoch
    )
    RETURNING * INTO v_movement;

    RETURN NEXT v_movement;
  END LOOP;

  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_undo_score_movement(p_movement_id UUID)
RETURNS public.score_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_movement public.score_movements%ROWTYPE;
  v_current_epoch INT;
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

  SELECT score_epoch INTO v_current_epoch
  FROM public.competitions
  WHERE id = v_movement.competition_id;

  IF v_movement.score_epoch <> COALESCE(v_current_epoch, 0) THEN
    RAISE EXCEPTION 'El movimiento pertenece a una ronda reiniciada y ya no puede deshacerse.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_movement.undone THEN
    RAISE EXCEPTION 'El movimiento ya fue revertido con anterioridad.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.score_movements
  SET undone = true,
      undone_at = timezone('utc'::text, now()),
      undone_by = v_uid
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

-- ------------------------------------------------------------------------------
-- 6. Reinicio de puntuaciones con auditoría y nueva ronda
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reset_scores(p_competition_id UUID)
RETURNS public.competition_score_resets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_competition public.competitions%ROWTYPE;
  v_reset public.competition_score_resets%ROWTYPE;
  v_previous_sum BIGINT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  SELECT * INTO v_competition
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(SUM(score), 0) INTO v_previous_sum
  FROM public.groups
  WHERE competition_id = p_competition_id;

  PERFORM 1
  FROM public.groups
  WHERE competition_id = p_competition_id
  FOR UPDATE;

  UPDATE public.competitions
  SET score_epoch = score_epoch + 1,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_competition_id
  RETURNING * INTO v_competition;

  UPDATE public.groups
  SET score = 0,
      updated_at = timezone('utc'::text, now())
  WHERE competition_id = p_competition_id;

  INSERT INTO public.competition_score_resets (
    competition_id,
    epoch_number,
    reset_by,
    previous_score_sum
  )
  VALUES (
    p_competition_id,
    v_competition.score_epoch,
    v_uid,
    v_previous_sum
  )
  RETURNING * INTO v_reset;

  RETURN v_reset;
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. Reordenamiento estático de grupos (display_order)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reorder_groups(
  p_competition_id UUID,
  p_group_ids UUID[]
)
RETURNS SETOF public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_total_groups INT;
  v_total_input INT;
  v_distinct_input INT;
  v_valid_input INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_group_ids IS NULL OR array_length(p_group_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'El orden de grupos no puede estar vacío.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = p_competition_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COUNT(*) INTO v_total_groups
  FROM public.groups
  WHERE competition_id = p_competition_id;

  IF v_total_groups <> array_length(p_group_ids, 1) THEN
    RAISE EXCEPTION 'El orden debe incluir todos los grupos de la competencia.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(p_group_ids) AS item(id) WHERE item.id IS NULL
  ) THEN
    RAISE EXCEPTION 'El orden contiene identificadores nulos.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(DISTINCT item.id) INTO v_distinct_input
  FROM unnest(p_group_ids) AS item(id);

  IF v_distinct_input <> array_length(p_group_ids, 1) THEN
    RAISE EXCEPTION 'El orden contiene grupos duplicados.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_valid_input
  FROM public.groups g
  JOIN unnest(p_group_ids) WITH ORDINALITY AS item(id, ord)
    ON item.id = g.id
  WHERE g.competition_id = p_competition_id;

  IF v_valid_input <> v_total_groups THEN
    RAISE EXCEPTION 'El orden incluye grupos que no pertenecen a la competencia.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.groups g
  SET display_order = item.ord,
      updated_at = timezone('utc'::text, now())
  FROM unnest(p_group_ids) WITH ORDINALITY AS item(id, ord)
  WHERE g.id = item.id
    AND g.competition_id = p_competition_id;

  RETURN QUERY
  SELECT *
  FROM public.groups
  WHERE competition_id = p_competition_id
  ORDER BY display_order ASC, name ASC;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. Publicación: numeración MAX+1 para permitir huecos por borrado
-- ------------------------------------------------------------------------------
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
  v_next_number INTEGER;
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

  SELECT COALESCE(MAX(publication_number), 0) + 1 INTO v_next_number
  FROM public.competition_result_publications
  WHERE competition_id = p_competition_id;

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
    v_next_number,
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

-- ------------------------------------------------------------------------------
-- 9. Borrado autorizado de una versión (solo Superadmin, con bypass controlado)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_published_results_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.allow_publication_delete', true) = 'on'
     AND public.is_superadmin() THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Los resultados publicados son inmutables: no se permite % sobre public.%.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_competition_result_publication(
  p_publication_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_publication public.competition_result_publications%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin']::public.user_role[]
  );

  SELECT * INTO v_publication
  FROM public.competition_result_publications
  WHERE id = p_publication_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La publicación indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1
  FROM public.competitions
  WHERE id = v_publication.competition_id
  FOR UPDATE;

  PERFORM set_config('app.allow_publication_delete', 'on', true);

  DELETE FROM public.competition_results
  WHERE publication_id = p_publication_id;

  DELETE FROM public.competition_result_publications
  WHERE id = p_publication_id;

  PERFORM set_config('app.allow_publication_delete', '', true);

  UPDATE public.competition_display_state
  SET scene = 'scoreboard',
      ceremony_publication_id = NULL,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE competition_id = v_publication.competition_id
    AND ceremony_publication_id = p_publication_id;

  RETURN true;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. RPC de escena y contador sincronizado con hora del servidor
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_display_scene(
  p_competition_id UUID,
  p_scene TEXT,
  p_publication_id UUID DEFAULT NULL
)
RETURNS public.competition_display_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  IF p_scene IS NULL OR p_scene NOT IN ('scoreboard', 'ceremony') THEN
    RAISE EXCEPTION 'Escena de proyección inválida.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.competitions WHERE id = p_competition_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_scene = 'ceremony' THEN
    IF p_publication_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.competition_result_publications
      WHERE id = p_publication_id
        AND competition_id = p_competition_id
    ) THEN
      RAISE EXCEPTION 'La publicación oficial indicada no existe para esta competencia.'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  INSERT INTO public.competition_display_state (
    competition_id,
    scene,
    ceremony_publication_id,
    updated_by,
    updated_at
  )
  VALUES (
    p_competition_id,
    p_scene,
    CASE WHEN p_scene = 'ceremony' THEN p_publication_id ELSE NULL END,
    v_uid,
    timezone('utc'::text, now())
  )
  ON CONFLICT (competition_id) DO UPDATE
  SET scene = EXCLUDED.scene,
      ceremony_publication_id = EXCLUDED.ceremony_publication_id,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_state;

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_timer_action(
  p_competition_id UUID,
  p_action TEXT,
  p_minutes INTEGER DEFAULT NULL,
  p_seconds INTEGER DEFAULT NULL
)
RETURNS public.competition_display_state
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_total INT;
  v_remaining INT;
  v_new_remaining INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Superadmin', 'Admin']::public.user_role[]
  );

  PERFORM 1 FROM public.competitions WHERE id = p_competition_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La competencia indicada no existe.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.competition_display_state (competition_id)
  VALUES (p_competition_id)
  ON CONFLICT (competition_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.competition_display_state
  WHERE competition_id = p_competition_id
  FOR UPDATE;

  v_now := now();

  IF v_state.timer_status = 'running' THEN
    v_remaining := CASE
      WHEN v_state.timer_ends_at IS NULL THEN 0
      ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_state.timer_ends_at - v_now)))::INT)
    END;
  ELSE
    v_remaining := v_state.timer_remaining_seconds;
  END IF;

  IF p_action = 'start' THEN
    IF p_minutes IS NULL OR p_seconds IS NULL
       OR p_minutes < 0 OR p_seconds < 0 OR p_seconds > 59 THEN
      RAISE EXCEPTION 'Configura minutos y segundos válidos para el contador.'
        USING ERRCODE = '22023';
    END IF;

    v_total := (p_minutes * 60) + p_seconds;
    IF v_total <= 0 THEN
      RAISE EXCEPTION 'El tiempo configurado debe ser mayor que cero.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'running',
        timer_duration_seconds = v_total,
        timer_remaining_seconds = v_total,
        timer_ends_at = v_now + make_interval(secs => v_total),
        timer_show_minutes = (p_minutes > 0),
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'start',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'pause' THEN
    IF v_state.timer_status <> 'running' THEN
      RAISE EXCEPTION 'El contador no está en marcha.'
        USING ERRCODE = '22023';
    END IF;
    IF v_remaining <= 0 THEN
      RAISE EXCEPTION 'El contador ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'paused',
        timer_remaining_seconds = v_remaining,
        timer_ends_at = NULL,
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'pause',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'resume' THEN
    IF v_state.timer_status <> 'paused' THEN
      RAISE EXCEPTION 'El contador no está pausado.'
        USING ERRCODE = '22023';
    END IF;
    IF v_state.timer_remaining_seconds <= 0 THEN
      RAISE EXCEPTION 'El contador ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.competition_display_state
    SET timer_status = 'running',
        timer_ends_at = v_now + make_interval(secs => v_state.timer_remaining_seconds),
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'resume',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'stop' THEN
    UPDATE public.competition_display_state
    SET timer_status = 'stopped',
        timer_remaining_seconds = 0,
        timer_ends_at = NULL,
        timer_sequence = timer_sequence + 1,
        timer_last_action = 'stop',
        updated_by = v_uid,
        updated_at = v_now
    WHERE competition_id = p_competition_id
    RETURNING * INTO v_state;

  ELSIF p_action = 'add_30' THEN
    IF v_state.timer_status NOT IN ('running', 'paused') OR v_remaining <= 0 THEN
      RAISE EXCEPTION 'El contador no está activo o ya expiró.'
        USING ERRCODE = '22023';
    END IF;

    v_new_remaining := v_remaining + 30;

    IF v_state.timer_status = 'paused' THEN
      UPDATE public.competition_display_state
      SET timer_duration_seconds = timer_duration_seconds + 30,
          timer_remaining_seconds = v_new_remaining,
          timer_ends_at = NULL,
          timer_sequence = timer_sequence + 1,
          timer_last_action = 'add_30',
          updated_by = v_uid,
          updated_at = v_now
      WHERE competition_id = p_competition_id
      RETURNING * INTO v_state;
    ELSE
      UPDATE public.competition_display_state
      SET timer_duration_seconds = timer_duration_seconds + 30,
          timer_remaining_seconds = v_new_remaining,
          timer_ends_at = v_now + make_interval(secs => v_new_remaining),
          timer_sequence = timer_sequence + 1,
          timer_last_action = 'add_30',
          updated_by = v_uid,
          updated_at = v_now
      WHERE competition_id = p_competition_id
      RETURNING * INTO v_state;
    END IF;

  ELSE
    RAISE EXCEPTION 'Acción de contador no soportada: %.', p_action
      USING ERRCODE = '22023';
  END IF;

  RETURN v_state;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_display_control_state(p_competition_id UUID)
RETURNS TABLE (
  competition_id UUID,
  scene TEXT,
  ceremony_publication_id UUID,
  timer_status TEXT,
  timer_duration_seconds INT,
  timer_remaining_seconds INT,
  timer_ends_at TIMESTAMPTZ,
  timer_show_minutes BOOLEAN,
  timer_sequence BIGINT,
  timer_last_action TEXT,
  updated_at TIMESTAMPTZ,
  server_now TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.id,
    COALESCE(s.scene, 'scoreboard'),
    s.ceremony_publication_id,
    COALESCE(s.timer_status, 'stopped'),
    COALESCE(s.timer_duration_seconds, 0),
    CASE
      WHEN COALESCE(s.timer_status, 'stopped') = 'running'
        AND s.timer_ends_at IS NOT NULL
        THEN GREATEST(
          0,
          CEIL(EXTRACT(EPOCH FROM (s.timer_ends_at - timezone('utc'::text, now()))))::INT
        )
      ELSE COALESCE(s.timer_remaining_seconds, 0)
    END,
    s.timer_ends_at,
    COALESCE(s.timer_show_minutes, false),
    COALESCE(s.timer_sequence, 0),
    s.timer_last_action,
    COALESCE(s.updated_at, c.updated_at),
    timezone('utc'::text, now())
  FROM public.competitions c
  LEFT JOIN public.competition_display_state s
    ON s.competition_id = c.id
  WHERE c.id = p_competition_id;
$$;

-- ------------------------------------------------------------------------------
-- 11. RLS, GRANTS y Realtime de las nuevas tablas
-- ------------------------------------------------------------------------------
ALTER TABLE public.competition_score_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_display_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "competition_score_resets_select_authenticated"
  ON public.competition_score_resets;
CREATE POLICY "competition_score_resets_select_authenticated"
  ON public.competition_score_resets FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_display_state_select_all"
  ON public.competition_display_state;
CREATE POLICY "competition_display_state_select_all"
  ON public.competition_display_state FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.competition_score_resets FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_score_resets TO authenticated;

REVOKE ALL ON TABLE public.competition_display_state FROM anon, authenticated;
GRANT SELECT ON TABLE public.competition_display_state TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_display_control_state(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_display_control_state(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_display_control_state(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_scores(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_reorder_groups(UUID, UUID[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_timer_action(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_competition_result_publication(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_reset_scores(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reorder_groups(UUID, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_display_scene(UUID, TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_timer_action(UUID, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_competition_result_publication(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.prevent_published_results_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_role_protection() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_delete_protection() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.competition_display_state REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'competition_display_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_display_state;
  END IF;
END $$;

-- ==============================================================================
-- MIGRATION 008: Borrado completo de historial de movimientos (Superadmin)
-- ==============================================================================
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

-- ==============================================================================
-- Migración 009: Módulo Tutti Frutti (¡Basta! / Stop)
-- Tablas, funciones RPC, RLS y grants.
--
-- Flujo:
--   1. Admin/Helper/Superadmin configuran "Secciones" (lista reutilizable).
--   2. Al crear la partida se congela la lista de grupos y se aseguran tokens fijos
--      (un QR por grupo). El primer dispositivo que abre el token lo reclama.
--   3. "Iniciar ronda" crea la ronda en estado 'letter' (ruleta de letras).
--   4. "Detener letra" fija la letra, elige 7 secciones al azar y pasa a
--      'reveal' para mostrar animadamente las secciones a completar.
--   5. "Comenzar ronda" inicia la cuenta regresiva 3-2-1: pasa a 'playing' con
--      starts_at = now() + 3 s y ends_at = starts_at + 120 s. Los campos de
--      respuesta permanecen bloqueados hasta que termina la cuenta regresiva.
--   6. Cada envío de un grupo incrementa finish_count y acelera el temporizador
--      (x2, x4, x8…): recalcula ends_at de pared a la mitad, de modo que el
--      tiempo restante efectivo (escalado por el multiplicador) no salta y
--      solo avanza más rápido.
--   7. "Finalizar ronda" pasa a 'review': el operador puntúa cada respuesta con
--      0, +50 o +100. La proyección muestra el avance en vivo.
--   8. "Publicar resultados de ronda" pasa a 'results' y muestra el podio.
--   9. "Terminar partida" cierra la partida; los totales se muestran en un
--      resumen manual para copiar al marcador general (no escribe en
--      score_movements).

-- ------------------------------------------------------------------------------
-- 0. Limpieza de definiciones previas (re-aplicación segura)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_tutti_frutti_display_state(UUID);
DROP FUNCTION IF EXISTS public.claim_tutti_frutti_token(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.get_tutti_frutti_player_state(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN);
DROP FUNCTION IF EXISTS public.admin_create_tutti_frutti_match(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_start_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.get_tutti_frutti_admin_state(UUID);
DROP FUNCTION IF EXISTS public.admin_get_tutti_frutti_state(UUID);
DROP FUNCTION IF EXISTS public.admin_ensure_tutti_frutti_tokens(UUID);
DROP FUNCTION IF EXISTS public.admin_start_tutti_frutti_match(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_lock_tutti_frutti_round(UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_begin_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_set_tutti_frutti_review_group(UUID, UUID);
DROP FUNCTION IF EXISTS public.admin_finish_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_score_tutti_frutti_answer(UUID, INT);
DROP FUNCTION IF EXISTS public.admin_publish_tutti_frutti_round(UUID);
DROP FUNCTION IF EXISTS public.admin_finish_tutti_frutti_match(UUID);
DROP FUNCTION IF EXISTS public.admin_set_tutti_frutti_scene(UUID, TEXT);

-- Habilitar la escena 'tutti_frutti' en el estado de proyección compartido.
ALTER TABLE public.competition_display_state
  DROP CONSTRAINT IF EXISTS competition_display_state_scene_check;
ALTER TABLE public.competition_display_state
  ADD CONSTRAINT competition_display_state_scene_check
  CHECK (scene IN ('scoreboard', 'ceremony', 'tutti_frutti'));

-- ------------------------------------------------------------------------------
-- 1. Secciones configurables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(trim(name)) <= 100),
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (competition_id, name)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_sections_competition_active
  ON public.tutti_frutti_sections(competition_id, is_active, display_order);

-- ------------------------------------------------------------------------------
-- 2. Tokens fijos por grupo (QR)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_group_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE CHECK (length(token) >= 32),
  claimed_device_id TEXT,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (competition_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_competition_group
  ON public.tutti_frutti_group_tokens(competition_id, group_id);
CREATE INDEX IF NOT EXISTS idx_tutti_frutti_tokens_token
  ON public.tutti_frutti_group_tokens(token);

-- ------------------------------------------------------------------------------
-- 3. Partidas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(trim(name)) <= 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_matches_competition_status
  ON public.tutti_frutti_matches(competition_id, status);

-- ------------------------------------------------------------------------------
-- 4. Snapshot de grupos en la partida
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_match_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.tutti_frutti_matches(id) ON DELETE CASCADE,
  group_id UUID NOT NULL,
  group_name TEXT NOT NULL,
  group_color TEXT NOT NULL,
  group_order INT NOT NULL DEFAULT 0,
  UNIQUE (match_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_match_groups_match
  ON public.tutti_frutti_match_groups(match_id, group_order);

-- ------------------------------------------------------------------------------
-- 5. Rondas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.tutti_frutti_matches(id) ON DELETE CASCADE,
  round_number INT NOT NULL,
  letter TEXT NOT NULL CHECK (length(letter) = 1),
  status TEXT NOT NULL DEFAULT 'letter'
    CHECK (status IN ('letter', 'reveal', 'playing', 'review', 'results', 'closed')),
  duration_seconds INT NOT NULL DEFAULT 120 CHECK (duration_seconds > 0),
  started_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  finish_count INT NOT NULL DEFAULT 0 CHECK (finish_count >= 0),
  review_group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (match_id, round_number)
);

-- Actualización idempotente para bases donde la migración 009 ya existía.
ALTER TABLE public.tutti_frutti_rounds
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ;
ALTER TABLE public.tutti_frutti_rounds
  ADD COLUMN IF NOT EXISTS review_group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL;
ALTER TABLE public.tutti_frutti_rounds
  DROP CONSTRAINT IF EXISTS tutti_frutti_rounds_status_check;
ALTER TABLE public.tutti_frutti_rounds
  ADD CONSTRAINT tutti_frutti_rounds_status_check
  CHECK (status IN ('letter', 'reveal', 'playing', 'review', 'results', 'closed'));

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_rounds_match_status
  ON public.tutti_frutti_rounds(match_id, status);

-- ------------------------------------------------------------------------------
-- 6. Secciones elegidas para cada ronda (snapshot)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_round_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.tutti_frutti_rounds(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.tutti_frutti_sections(id) ON DELETE SET NULL,
  section_name TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  UNIQUE (round_id, section_id),
  UNIQUE (round_id, display_order)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_round_sections_round
  ON public.tutti_frutti_round_sections(round_id, display_order);

-- ------------------------------------------------------------------------------
-- 7. Envíos por grupo/ronda
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES public.tutti_frutti_rounds(id) ON DELETE CASCADE,
  group_id UUID NOT NULL,
  device_id TEXT NOT NULL,
  finish_order INT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (round_id, group_id),
  UNIQUE (round_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_submissions_round
  ON public.tutti_frutti_submissions(round_id, finish_order);

-- ------------------------------------------------------------------------------
-- 8. Respuestas por envío/sección
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tutti_frutti_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.tutti_frutti_submissions(id) ON DELETE CASCADE,
  round_section_id UUID NOT NULL REFERENCES public.tutti_frutti_round_sections(id) ON DELETE CASCADE,
  answer_text TEXT NOT NULL DEFAULT '' CHECK (length(answer_text) <= 200),
  score INT NOT NULL DEFAULT 0 CHECK (score IN (0, 50, 100)),
  scored_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  scored_at TIMESTAMPTZ,
  UNIQUE (submission_id, round_section_id)
);

CREATE INDEX IF NOT EXISTS idx_tutti_frutti_answers_submission
  ON public.tutti_frutti_answers(submission_id);
CREATE INDEX IF NOT EXISTS idx_tutti_frutti_answers_round_section
  ON public.tutti_frutti_answers(round_section_id);

-- ------------------------------------------------------------------------------
-- 9. RLS y permisos directos (todo el acceso pasa por RPC SECURITY DEFINER)
-- ------------------------------------------------------------------------------
ALTER TABLE public.tutti_frutti_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_group_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_match_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_round_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutti_frutti_answers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tutti_frutti_sections FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_group_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_matches FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_match_groups FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_rounds FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_round_sections FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_submissions FROM anon, authenticated;
REVOKE ALL ON TABLE public.tutti_frutti_answers FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 10. Funciones RPC
-- ------------------------------------------------------------------------------

-- 10.1 Estado completo para el operador (Admin/Helper/Superadmin)
CREATE FUNCTION public.admin_get_tutti_frutti_state(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = p_competition_id
  ORDER BY CASE WHEN m.status = 'active' THEN 0 ELSE 1 END, m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'competitionId', p_competition_id,
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE to_jsonb(v_match) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE to_jsonb(v_round) END,
    'sections', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) ORDER BY s.display_order, s.created_at)
      FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id
    ), '[]'::jsonb),
    'roundSections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'sectionId', rs.section_id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', mg.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'groupOrder', mg.group_order
      ) ORDER BY mg.group_order)
      FROM public.tutti_frutti_match_groups mg
      WHERE mg.match_id = v_match.id
    ), (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'groupId', g.id,
        'groupName', g.name,
        'groupColor', g.color,
        'groupOrder', g.display_order
      ) ORDER BY g.display_order, g.name), '[]'::jsonb)
      FROM public.groups g
      WHERE g.competition_id = p_competition_id AND g.is_active = true
    )),
    'tokens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id,
        'groupId', t.group_id,
        'groupName', g.name,
        'groupColor', g.color,
        'token', t.token,
        'claimedDeviceId', t.claimed_device_id,
        'claimedAt', t.claimed_at
      ) ORDER BY g.display_order, g.name)
      FROM public.tutti_frutti_group_tokens t
      JOIN public.groups g ON g.id = t.group_id
      WHERE t.competition_id = p_competition_id
    ), '[]'::jsonb),
    'submissions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id,
        'roundId', s.round_id,
        'groupId', s.group_id,
        'finishOrder', s.finish_order,
        'submittedAt', s.submitted_at,
        'answers', COALESCE((
          SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
            'id', a.id,
            'answerText', a.answer_text,
            'score', a.score,
            'scoredAt', a.scored_at
          ))
          FROM public.tutti_frutti_answers a
          WHERE a.submission_id = s.id
        ), '{}'::jsonb)
      ) ORDER BY s.finish_order)
      FROM public.tutti_frutti_submissions s
      WHERE s.round_id = v_round.id
    ), '[]'::jsonb),
    'roundScores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'roundId', r.id,
        'roundNumber', r.round_number,
        'letter', r.letter,
        'groupId', mg.group_id,
        'roundScore', COALESCE(sc.total, 0)
      ) ORDER BY r.round_number, mg.group_order)
      FROM public.tutti_frutti_rounds r
      JOIN public.tutti_frutti_match_groups mg ON mg.match_id = r.match_id
      LEFT JOIN LATERAL (
        SELECT SUM(a.score)::INT AS total
        FROM public.tutti_frutti_submissions s
        JOIN public.tutti_frutti_answers a ON a.submission_id = s.id
        WHERE s.round_id = r.id AND s.group_id = mg.group_id
      ) sc ON true
      WHERE r.match_id = v_match.id
        AND r.status IN ('review', 'results', 'closed')
    ), '[]'::jsonb),
    'serverNow', now()
  );
END;
$$;

-- 10.2 Estado público para /display (sin tokens ni datos de dispositivo)
CREATE FUNCTION public.get_tutti_frutti_display_state(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = p_competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'competitionId', p_competition_id,
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE to_jsonb(v_match) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE to_jsonb(v_round) END,
    'sections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'sectionId', rs.section_id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'groups', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', mg.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'groupOrder', mg.group_order
      ) ORDER BY mg.group_order)
      FROM public.tutti_frutti_match_groups mg
      WHERE mg.match_id = v_match.id
    ), '[]'::jsonb),
    'submissions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'groupId', s.group_id,
        'groupName', mg.group_name,
        'groupColor', mg.group_color,
        'finishOrder', s.finish_order,
        'submittedAt', s.submitted_at,
        'answers', COALESCE((
          SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
            'answerText', a.answer_text,
            'score', a.score
          ))
          FROM public.tutti_frutti_answers a
          WHERE a.submission_id = s.id
        ), '{}'::jsonb)
      ) ORDER BY s.finish_order)
      FROM public.tutti_frutti_submissions s
      JOIN public.tutti_frutti_match_groups mg
        ON mg.match_id = v_match.id AND mg.group_id = s.group_id
      WHERE s.round_id = v_round.id
    ), '[]'::jsonb),
    'roundScores', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'roundId', r.id,
        'roundNumber', r.round_number,
        'letter', r.letter,
        'groupId', mg.group_id,
        'roundScore', COALESCE(sc.total, 0)
      ) ORDER BY r.round_number, mg.group_order)
      FROM public.tutti_frutti_rounds r
      JOIN public.tutti_frutti_match_groups mg ON mg.match_id = r.match_id
      LEFT JOIN LATERAL (
        SELECT SUM(a.score)::INT AS total
        FROM public.tutti_frutti_submissions s
        JOIN public.tutti_frutti_answers a ON a.submission_id = s.id
        WHERE s.round_id = r.id AND s.group_id = mg.group_id
      ) sc ON true
      WHERE r.match_id = v_match.id
        AND r.status IN ('review', 'results', 'closed')
    ), '[]'::jsonb),
    'serverNow', now()
  );
END;
$$;

-- 10.3 Reclamar token: el primer dispositivo que abre el QR queda vinculado
CREATE FUNCTION public.claim_tutti_frutti_token(p_token TEXT, p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_group public.groups%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF p_device_id IS NULL OR length(trim(p_device_id)) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Identificador de dispositivo inválido.');
  END IF;

  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  FOR UPDATE;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  IF v_token.claimed_device_id IS NULL THEN
    UPDATE public.tutti_frutti_group_tokens
    SET claimed_device_id = p_device_id,
        claimed_at = timezone('utc'::text, now())
    WHERE id = v_token.id;
  END IF;

  SELECT * INTO v_group FROM public.groups g WHERE g.id = v_token.group_id;

  RETURN jsonb_build_object(
    'success', true,
    'group', jsonb_build_object(
      'id', v_group.id,
      'name', v_group.name,
      'color', v_group.color
    )
  );
END;
$$;

-- 10.4 Estado del participante
CREATE FUNCTION public.get_tutti_frutti_player_state(p_token TEXT, p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_group public.groups%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_sub public.tutti_frutti_submissions%ROWTYPE;
BEGIN
  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  LIMIT 1;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('isValid', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'isValid', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  SELECT * INTO v_group FROM public.groups g WHERE g.id = v_token.group_id;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = v_token.competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NOT NULL THEN
    SELECT * INTO v_round
    FROM public.tutti_frutti_rounds r
    WHERE r.match_id = v_match.id
    ORDER BY r.round_number DESC
    LIMIT 1;

    IF v_round.id IS NOT NULL THEN
      SELECT * INTO v_sub
      FROM public.tutti_frutti_submissions s
      WHERE s.round_id = v_round.id AND s.group_id = v_token.group_id
      LIMIT 1;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'isValid', true,
    'token', p_token,
    'deviceId', p_device_id,
    'isClaimedByThisDevice', v_token.claimed_device_id = p_device_id,
    'group', jsonb_build_object(
      'id', v_group.id,
      'name', v_group.name,
      'color', v_group.color
    ),
    'match', CASE WHEN v_match.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_match.id,
      'name', v_match.name,
      'status', v_match.status
    ) END,
    'round', CASE WHEN v_round.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_round.id,
      'roundNumber', v_round.round_number,
      'letter', v_round.letter,
      'status', v_round.status,
      'endsAt', v_round.ends_at,
      'startsAt', v_round.starts_at,
      'durationSeconds', v_round.duration_seconds,
      'finishCount', v_round.finish_count,
      'multiplier', POWER(2, v_round.finish_count)::INT
    ) END,
    'sections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'name', rs.section_name,
        'displayOrder', rs.display_order
      ) ORDER BY rs.display_order)
      FROM public.tutti_frutti_round_sections rs
      WHERE rs.round_id = v_round.id
    ), '[]'::jsonb),
    'mySubmission', CASE WHEN v_sub.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_sub.id,
      'finishOrder', v_sub.finish_order,
      'submittedAt', v_sub.submitted_at,
      'answers', COALESCE((
        SELECT jsonb_object_agg(a.round_section_id::text, jsonb_build_object(
          'answerText', a.answer_text,
          'score', a.score
        ))
        FROM public.tutti_frutti_answers a
        WHERE a.submission_id = v_sub.id
      ), '{}'::jsonb),
      'totalScore', COALESCE((
        SELECT SUM(a.score)::INT
        FROM public.tutti_frutti_answers a
        WHERE a.submission_id = v_sub.id
      ), 0)
    ) END,
    'serverNow', now()
  );
END;
$$;

-- 10.5 Enviar respuestas (participante). Un envío por grupo y ronda.
CREATE FUNCTION public.submit_tutti_frutti_answers(
  p_token TEXT,
  p_device_id TEXT,
  p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token public.tutti_frutti_group_tokens%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_sub public.tutti_frutti_submissions%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_rs RECORD;
  v_text TEXT;
  v_finish_order INT;
  v_new_finish_count INT;
  v_new_ends_at TIMESTAMPTZ;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF p_device_id IS NULL OR length(trim(p_device_id)) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Identificador de dispositivo inválido.');
  END IF;

  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Formato de respuestas inválido.');
  END IF;

  SELECT * INTO v_token
  FROM public.tutti_frutti_group_tokens t
  WHERE t.token = p_token
  FOR UPDATE;

  IF v_token.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token inválido.');
  END IF;

  IF v_token.claimed_device_id IS NOT NULL
     AND v_token.claimed_device_id <> p_device_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este enlace ya está vinculado a otro dispositivo.'
    );
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.competition_id = v_token.competition_id AND m.status = 'active'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay una partida activa.');
  END IF;

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = v_match.id
  ORDER BY r.round_number DESC
  LIMIT 1
  FOR UPDATE;

  IF v_round.id IS NULL OR v_round.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay una ronda en curso.');
  END IF;

  v_now := now();

  IF v_round.starts_at IS NOT NULL AND v_now < v_round.starts_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda aún no ha comenzado. Espera la cuenta regresiva.');
  END IF;

  IF v_round.ends_at IS NULL OR v_now > v_round.ends_at THEN
    RETURN jsonb_build_object('success', false, 'error', 'El tiempo de la ronda ha terminado.');
  END IF;

  SELECT * INTO v_sub
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_round.id AND s.group_id = v_token.group_id
  LIMIT 1;

  IF v_sub.id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Este grupo ya envió sus respuestas.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tutti_frutti_submissions s
    WHERE s.round_id = v_round.id AND s.device_id = p_device_id
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este dispositivo ya envió respuestas en esta ronda.'
    );
  END IF;

  SELECT COALESCE(MAX(s.finish_order), 0) + 1 INTO v_finish_order
  FROM public.tutti_frutti_submissions s
  WHERE s.round_id = v_round.id;

  INSERT INTO public.tutti_frutti_submissions (
    round_id, group_id, device_id, finish_order
  )
  VALUES (v_round.id, v_token.group_id, p_device_id, v_finish_order)
  RETURNING * INTO v_sub;

  -- Primera apertura válida del enlace: queda vinculado a este dispositivo.
  IF v_token.claimed_device_id IS NULL THEN
    UPDATE public.tutti_frutti_group_tokens
    SET claimed_device_id = p_device_id,
        claimed_at = v_now
    WHERE id = v_token.id;
  END IF;

  -- Insertar una fila por cada sección de la ronda (permite respuestas en blanco).
  FOR v_rs IN
    SELECT rs.id
    FROM public.tutti_frutti_round_sections rs
    WHERE rs.round_id = v_round.id
    ORDER BY rs.display_order
  LOOP
    v_text := NULL;
    SELECT TRIM(COALESCE(item->>'text', ''))
    INTO v_text
    FROM jsonb_array_elements(p_answers) AS item
    WHERE item->>'roundSectionId' = v_rs.id::text
    LIMIT 1;

    v_text := COALESCE(v_text, '');
    IF length(v_text) > 200 THEN
      v_text := LEFT(v_text, 200);
    END IF;

    INSERT INTO public.tutti_frutti_answers (
      submission_id, round_section_id, answer_text
    )
    VALUES (v_sub.id, v_rs.id, v_text);
  END LOOP;

  -- Aceleración: el tiempo restante se divide entre 2 por cada envío.
  v_new_finish_count := v_round.finish_count + 1;
  v_new_ends_at := v_now + ((v_round.ends_at - v_now) / 2);

  UPDATE public.tutti_frutti_rounds
  SET finish_count = v_new_finish_count,
      ends_at = v_new_ends_at
  WHERE id = v_round.id;

  RETURN jsonb_build_object(
    'success', true,
    'finishOrder', v_finish_order,
    'endsAt', v_new_ends_at,
    'finishCount', v_new_finish_count,
    'multiplier', POWER(2, v_new_finish_count)::INT,
    'serverNow', v_now
  );
END;
$$;

-- 10.6 Gestión de secciones
CREATE FUNCTION public.admin_manage_tutti_frutti_sections(
  p_competition_id UUID,
  p_action TEXT,
  p_section_id UUID DEFAULT NULL,
  p_name TEXT DEFAULT NULL,
  p_display_order INT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_section public.tutti_frutti_sections%ROWTYPE;
  v_name TEXT;
  v_next_order INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_action = 'create' THEN
    v_name := TRIM(COALESCE(p_name, ''));
    IF length(v_name) = 0 OR length(v_name) > 100 THEN
      RETURN jsonb_build_object('success', false, 'error', 'El nombre de la sección es obligatorio (máx. 100 caracteres).');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id AND lower(s.name) = lower(v_name)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Ya existe una sección con ese nombre.');
    END IF;

    IF p_display_order IS NULL THEN
      SELECT COALESCE(MAX(s.display_order), -1) + 1 INTO v_next_order
      FROM public.tutti_frutti_sections s
      WHERE s.competition_id = p_competition_id;
    ELSE
      v_next_order := p_display_order;
    END IF;

    INSERT INTO public.tutti_frutti_sections (competition_id, name, display_order)
    VALUES (p_competition_id, v_name, v_next_order)
    RETURNING * INTO v_section;

    RETURN jsonb_build_object('success', true, 'section', to_jsonb(v_section));

  ELSIF p_action = 'update' THEN
    IF p_section_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Se requiere el ID de la sección.');
    END IF;

    SELECT * INTO v_section
    FROM public.tutti_frutti_sections s
    WHERE s.id = p_section_id AND s.competition_id = p_competition_id
    FOR UPDATE;

    IF v_section.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Sección no encontrada.');
    END IF;

    IF p_name IS NOT NULL THEN
      v_name := TRIM(p_name);
      IF length(v_name) = 0 OR length(v_name) > 100 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Nombre de sección inválido.');
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.tutti_frutti_sections s
        WHERE s.competition_id = p_competition_id
          AND lower(s.name) = lower(v_name)
          AND s.id <> p_section_id
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Ya existe una sección con ese nombre.');
      END IF;
    END IF;

    UPDATE public.tutti_frutti_sections
    SET name = COALESCE(v_name, name),
        display_order = COALESCE(p_display_order, display_order),
        is_active = COALESCE(p_is_active, is_active)
    WHERE id = p_section_id AND competition_id = p_competition_id
    RETURNING * INTO v_section;

    RETURN jsonb_build_object('success', true, 'section', to_jsonb(v_section));

  ELSIF p_action = 'delete' THEN
    IF p_section_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Se requiere el ID de la sección.');
    END IF;

    DELETE FROM public.tutti_frutti_sections
    WHERE id = p_section_id AND competition_id = p_competition_id
    RETURNING * INTO v_section;

    IF v_section.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Sección no encontrada.');
    END IF;

    RETURN jsonb_build_object('success', true, 'sectionId', p_section_id);

  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'Acción inválida.');
  END IF;
END;
$$;

-- 10.7 Asegurar tokens fijos por grupo
CREATE FUNCTION public.admin_ensure_tutti_frutti_tokens(p_competition_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  INSERT INTO public.tutti_frutti_group_tokens (competition_id, group_id, token)
  SELECT p_competition_id, g.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ON CONFLICT (competition_id, group_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- 10.8 Crear partida (congela grupos activos y asegura tokens)
CREATE FUNCTION public.admin_start_tutti_frutti_match(
  p_competition_id UUID,
  p_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_name TEXT;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_group_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  v_name := TRIM(COALESCE(p_name, ''));
  IF length(v_name) = 0 OR length(v_name) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'El nombre de la partida es obligatorio.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tutti_frutti_matches m
    WHERE m.competition_id = p_competition_id AND m.status = 'active'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ya existe una partida activa. Termínala antes de crear otra.');
  END IF;

  SELECT COUNT(*) INTO v_group_count
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true;

  IF v_group_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No hay grupos activos para la partida.');
  END IF;

  IF v_group_count > 10 THEN
    RETURN jsonb_build_object('success', false, 'error', 'El máximo es de 10 grupos por partida.');
  END IF;

  INSERT INTO public.tutti_frutti_matches (competition_id, name, created_by)
  VALUES (p_competition_id, v_name, v_uid)
  RETURNING * INTO v_match;

  INSERT INTO public.tutti_frutti_match_groups (
    match_id, group_id, group_name, group_color, group_order
  )
  SELECT v_match.id, g.id, g.name, g.color, g.display_order
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ORDER BY g.display_order, g.name;

  INSERT INTO public.tutti_frutti_group_tokens (competition_id, group_id, token)
  SELECT p_competition_id, g.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  FROM public.groups g
  WHERE g.competition_id = p_competition_id AND g.is_active = true
  ON CONFLICT (competition_id, group_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
END;
$$;

-- 10.9 Iniciar ronda (estado 'letter': ruleta de letras)
CREATE FUNCTION public.admin_start_tutti_frutti_round(p_match_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_last public.tutti_frutti_rounds%ROWTYPE;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_round_number INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Partida no encontrada.');
  END IF;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  SELECT * INTO v_last
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = p_match_id
  ORDER BY r.round_number DESC
  LIMIT 1;

  IF v_last.id IS NOT NULL AND v_last.status IN ('letter', 'reveal', 'playing', 'review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Termina o cancela la ronda actual antes de iniciar otra.');
  END IF;

  SELECT COALESCE(MAX(r.round_number), 0) + 1 INTO v_round_number
  FROM public.tutti_frutti_rounds r
  WHERE r.match_id = p_match_id;

  INSERT INTO public.tutti_frutti_rounds (
    match_id, round_number, letter, status, duration_seconds
  )
  VALUES (p_match_id, v_round_number, 'A', 'letter', 120)
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'round', to_jsonb(v_round));
END;
$$;

-- 10.10 Detener letra: fija letra, elige 7 secciones y pasa a 'reveal'
CREATE FUNCTION public.admin_lock_tutti_frutti_round(
  p_round_id UUID,
  p_letter TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_letter TEXT;
  v_sections_count INT;
  v_active_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  v_letter := UPPER(TRIM(COALESCE(p_letter, '')));
  IF v_letter NOT IN (
    'A','B','C','D','E','F','G','H','I','J','K','L','M','N','Ñ',
    'O','P','Q','R','S','T','U','V','W','X','Y','Z'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Letra inválida.');
  END IF;

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status <> 'letter' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La letra de esta ronda ya fue fijada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.tutti_frutti_sections s
  WHERE s.competition_id = v_match.competition_id AND s.is_active = true;

  IF v_active_count < 7 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Configura al menos 7 secciones activas antes de iniciar la ronda.');
  END IF;

  DELETE FROM public.tutti_frutti_round_sections rs WHERE rs.round_id = p_round_id;

  INSERT INTO public.tutti_frutti_round_sections (
    round_id, section_id, section_name, display_order
  )
  SELECT p_round_id, picked.id, picked.name, picked.ord
  FROM (
    SELECT s.id, s.name, ((row_number() OVER ()) - 1)::INT AS ord
    FROM (
      SELECT id, name
      FROM public.tutti_frutti_sections
      WHERE competition_id = v_match.competition_id AND is_active = true
      ORDER BY random()
      LIMIT 7
    ) s
  ) picked;

  SELECT COUNT(*) INTO v_sections_count
  FROM public.tutti_frutti_round_sections rs
  WHERE rs.round_id = p_round_id;

  UPDATE public.tutti_frutti_rounds
  SET letter = v_letter,
      status = 'reveal',
      duration_seconds = 120,
      started_at = NULL,
      starts_at = NULL,
      ends_at = NULL,
      finish_count = 0,
      review_group_id = NULL
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round),
    'sectionsCount', v_sections_count
  );
END;
$$;

-- 10.10b Comenzar ronda: cuenta regresiva 3-2-1 y luego 120 s de juego
CREATE FUNCTION public.admin_begin_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
  v_now TIMESTAMPTZ;
  v_starts_at TIMESTAMPTZ;
  v_sections_count INT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  IF v_round.status <> 'reveal' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La letra de la ronda aún no está lista o la ronda ya comenzó.');
  END IF;

  SELECT COUNT(*) INTO v_sections_count
  FROM public.tutti_frutti_round_sections rs
  WHERE rs.round_id = p_round_id;

  IF v_sections_count < 7 THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda no tiene 7 secciones sorteadas.');
  END IF;

  v_now := now();
  v_starts_at := v_now + interval '3 seconds';

  UPDATE public.tutti_frutti_rounds
  SET status = 'playing',
      duration_seconds = 120,
      started_at = v_now,
      starts_at = v_starts_at,
      ends_at = v_starts_at + interval '120 seconds',
      finish_count = 0
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round),
    'countdownSeconds', 3
  );
END;
$$;

-- 10.10c Seleccionar grupo para la pantalla /display durante revisión/resultados
CREATE FUNCTION public.admin_set_tutti_frutti_review_group(
  p_round_id UUID,
  p_group_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_match public.tutti_frutti_matches%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = v_round.match_id;

  IF v_match.id IS NULL OR v_match.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya está finalizada.');
  END IF;

  IF v_round.status NOT IN ('review', 'results') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Selecciona un grupo durante la revisión o resultados de la ronda.'
    );
  END IF;

  IF p_group_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.tutti_frutti_match_groups mg
    WHERE mg.match_id = v_round.match_id
      AND mg.group_id = p_group_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'El grupo no pertenece a esta partida.');
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET review_group_id = p_group_id
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object(
    'success', true,
    'round', to_jsonb(v_round)
  );
END;
$$;

-- 10.11 Finalizar ronda (pasa a revisión)
CREATE FUNCTION public.admin_finish_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
  v_new_status TEXT;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status IN ('letter', 'reveal') THEN
    v_new_status := 'closed';
  ELSIF v_round.status = 'playing' THEN
    v_new_status := 'review';
  ELSE
    RETURN jsonb_build_object('success', true, 'status', v_round.status);
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = v_new_status
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'status', v_round.status, 'round', to_jsonb(v_round));
END;
$$;

-- 10.12 Puntuar respuesta (0 / 50 / 100)
CREATE FUNCTION public.admin_score_tutti_frutti_answer(
  p_answer_id UUID,
  p_score INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round_status TEXT;
  v_match_status TEXT;
  v_answer public.tutti_frutti_answers%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_score IS NULL OR p_score NOT IN (0, 50, 100) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Puntuación inválida. Usa 0, 50 o 100.');
  END IF;

  SELECT * INTO v_answer
  FROM public.tutti_frutti_answers a
  WHERE a.id = p_answer_id
  FOR UPDATE;

  IF v_answer.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Respuesta no encontrada.');
  END IF;

  SELECT r.status, m.status
  INTO v_round_status, v_match_status
  FROM public.tutti_frutti_submissions s
  JOIN public.tutti_frutti_rounds r ON r.id = s.round_id
  JOIN public.tutti_frutti_matches m ON m.id = r.match_id
  WHERE s.id = v_answer.submission_id;

  IF v_match_status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La partida ya finalizó.');
  END IF;

  IF v_round_status NOT IN ('review', 'results') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Solo se puede puntuar durante la revisión de la ronda.');
  END IF;

  UPDATE public.tutti_frutti_answers
  SET score = p_score,
      scored_by = v_uid,
      scored_at = timezone('utc'::text, now())
  WHERE id = p_answer_id
  RETURNING * INTO v_answer;

  RETURN jsonb_build_object('success', true, 'answer', to_jsonb(v_answer));
END;
$$;

-- 10.13 Publicar resultados de la ronda
CREATE FUNCTION public.admin_publish_tutti_frutti_round(p_round_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_round public.tutti_frutti_rounds%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_round
  FROM public.tutti_frutti_rounds r
  WHERE r.id = p_round_id
  FOR UPDATE;

  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ronda no encontrada.');
  END IF;

  IF v_round.status IN ('letter', 'reveal', 'playing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Finaliza la ronda antes de publicar resultados.');
  END IF;

  IF v_round.status = 'closed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'La ronda fue cancelada.');
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = 'results'
  WHERE id = p_round_id
  RETURNING * INTO v_round;

  RETURN jsonb_build_object('success', true, 'round', to_jsonb(v_round));
END;
$$;

-- 10.14 Terminar partida
CREATE FUNCTION public.admin_finish_tutti_frutti_match(p_match_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_match public.tutti_frutti_matches%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  SELECT * INTO v_match
  FROM public.tutti_frutti_matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Partida no encontrada.');
  END IF;

  IF v_match.status = 'finished' THEN
    RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
  END IF;

  UPDATE public.tutti_frutti_rounds
  SET status = 'closed'
  WHERE match_id = p_match_id
    AND status IN ('letter', 'reveal', 'playing', 'review');

  UPDATE public.tutti_frutti_matches
  SET status = 'finished',
      finished_at = timezone('utc'::text, now())
  WHERE id = p_match_id
  RETURNING * INTO v_match;

  RETURN jsonb_build_object('success', true, 'match', to_jsonb(v_match));
END;
$$;

-- 10.15 Cambiar la proyección a/desde la escena Tutti Frutti
CREATE FUNCTION public.admin_set_tutti_frutti_scene(
  p_competition_id UUID,
  p_scene TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID;
  v_state public.competition_display_state%ROWTYPE;
BEGIN
  v_uid := public.require_active_operator(
    ARRAY['Admin', 'Helper', 'Superadmin']::public.user_role[]
  );

  IF p_scene IS NULL OR p_scene NOT IN ('tutti_frutti', 'scoreboard') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escena de proyección inválida.');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.competitions c WHERE c.id = p_competition_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'La competencia indicada no existe.');
  END IF;

  INSERT INTO public.competition_display_state (
    competition_id, scene, ceremony_publication_id, updated_by, updated_at
  )
  VALUES (p_competition_id, p_scene, NULL, v_uid, timezone('utc'::text, now()))
  ON CONFLICT (competition_id) DO UPDATE
  SET scene = EXCLUDED.scene,
      ceremony_publication_id = NULL,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_state;

  RETURN jsonb_build_object('success', true, 'scene', v_state.scene);
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. Grants
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_get_tutti_frutti_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_tutti_frutti_state(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_display_state(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_display_state(UUID) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_tutti_frutti_token(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tutti_frutti_player_state(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_tutti_frutti_answers(TEXT, TEXT, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_tutti_frutti_sections(UUID, TEXT, UUID, TEXT, INT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_ensure_tutti_frutti_tokens(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ensure_tutti_frutti_tokens(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_start_tutti_frutti_match(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_tutti_frutti_match(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_start_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_lock_tutti_frutti_round(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_lock_tutti_frutti_round(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_begin_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_begin_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_tutti_frutti_review_group(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_tutti_frutti_review_group(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_finish_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finish_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_score_tutti_frutti_answer(UUID, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_score_tutti_frutti_answer(UUID, INT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_publish_tutti_frutti_round(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_publish_tutti_frutti_round(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_finish_tutti_frutti_match(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finish_tutti_frutti_match(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_tutti_frutti_scene(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_tutti_frutti_scene(UUID, TEXT) TO authenticated;

