-- ==============================================================================
-- MIGRATION 002: Seguridad, Roles Fijos y Políticas RLS (Row Level Security)
-- 4 Roles Fijos: Superadmin, Admin, Helper, Observer
-- Protección Estricta contra Escalación de Privilegios
-- ==============================================================================

-- 1. Habilitar RLS en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_results ENABLE ROW LEVEL SECURITY;

-- 2. Funciones Auxiliares de Seguridad (SECURITY DEFINER para evitar recursión en RLS)

-- Obtener rol del usuario autenticado actual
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

-- Verificar si es Superadmin
CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.get_current_user_role() = 'Superadmin'::public.user_role;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Verificar si es Admin o Superadmin
CREATE OR REPLACE FUNCTION public.is_admin_or_superadmin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.get_current_user_role() IN ('Superadmin'::public.user_role, 'Admin'::public.user_role);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Verificar si tiene permiso para registrar puntos (Superadmin, Admin o Helper)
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

-- 3. Control de Escalación de Privilegios: Los usuarios NO pueden modificar sus propios roles
CREATE OR REPLACE FUNCTION public.enforce_profile_role_protection()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  -- Si el rol está cambiando, exigir que quien ejecuta la mutación sea Superadmin
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    SELECT role INTO v_caller_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_caller_role IS NULL OR v_caller_role != 'Superadmin'::public.user_role THEN
      RAISE EXCEPTION 'Acceso denegado: Solo los usuarios con rol Superadmin pueden modificar privilegios o roles de usuario.';
    END IF;
  END IF;

  -- Actualizar marca temporal
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profile_role_protection ON public.profiles;
CREATE TRIGGER trg_profile_role_protection
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_protection();

-- 4. Creación Automática de Perfil al registrarse un usuario en Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_count INT;
  v_initial_role public.user_role;
BEGIN
  -- Si la tabla profiles está vacía, el primer usuario registrado se convierte en Superadmin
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

-- ==============================================================================
-- 5. Políticas de Row Level Security (RLS)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PROFILES:
-- ------------------------------------------------------------------------------
-- Lectura: Solo usuarios autenticados pueden ver la lista de perfiles
CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

-- Inserción: Solo a través de Superadmin o trigger del sistema
CREATE POLICY "profiles_insert_superadmin"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (public.is_superadmin());

-- Actualización: Cada usuario puede actualizar su propio perfil (nombre, etc.),
-- o Superadmin puede actualizar cualquiera. El trigger trg_profile_role_protection
-- bloquea cualquier cambio al campo role a menos que el ejecutor sea Superadmin.
CREATE POLICY "profiles_update_policy"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_superadmin())
  WITH CHECK (auth.uid() = id OR public.is_superadmin());

-- Eliminación: Solo Superadmin puede eliminar perfiles
CREATE POLICY "profiles_delete_superadmin"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- ------------------------------------------------------------------------------
-- COMPETITIONS:
-- ------------------------------------------------------------------------------
-- Lectura: Pública (anon y authenticated) para permitir pantallas OBS / proyección
CREATE POLICY "competitions_select_all"
  ON public.competitions FOR SELECT
  TO anon, authenticated
  USING (true);

-- Inserción: Superadmin y Admin
CREATE POLICY "competitions_insert_admin"
  ON public.competitions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_superadmin());

-- Actualización: Superadmin y Admin
CREATE POLICY "competitions_update_admin"
  ON public.competitions FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());

-- Eliminación: Solo Superadmin
CREATE POLICY "competitions_delete_superadmin"
  ON public.competitions FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- ------------------------------------------------------------------------------
-- GROUPS:
-- ------------------------------------------------------------------------------
-- Lectura: Pública (anon y authenticated)
CREATE POLICY "groups_select_all"
  ON public.groups FOR SELECT
  TO anon, authenticated
  USING (true);

-- Inserción: Superadmin y Admin
CREATE POLICY "groups_insert_admin"
  ON public.groups FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_or_superadmin());

-- Actualización: Superadmin y Admin
CREATE POLICY "groups_update_admin"
  ON public.groups FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());

-- Eliminación: Superadmin y Admin
CREATE POLICY "groups_delete_admin"
  ON public.groups FOR DELETE
  TO authenticated
  USING (public.is_admin_or_superadmin());

-- ------------------------------------------------------------------------------
-- SCORE_MOVEMENTS:
-- ------------------------------------------------------------------------------
-- Lectura: Pública (anon y authenticated para cintillo y auditoría de proyección)
CREATE POLICY "score_movements_select_all"
  ON public.score_movements FOR SELECT
  TO anon, authenticated
  USING (true);

-- Inserción: Superadmin, Admin y Helper (con validación de identidad)
CREATE POLICY "score_movements_insert_authorized"
  ON public.score_movements FOR INSERT
  TO authenticated
  WITH CHECK (
    public.can_record_scores()
    AND auth.uid() = created_by
  );

-- Actualización (deshacer / anular): Solo Superadmin y Admin
CREATE POLICY "score_movements_update_undo_admin"
  ON public.score_movements FOR UPDATE
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (
    public.is_admin_or_superadmin()
    AND undone_by = auth.uid()
  );

-- Eliminación: Bloqueada para todos excepto Superadmin en tareas de mantenimiento
CREATE POLICY "score_movements_delete_superadmin"
  ON public.score_movements FOR DELETE
  TO authenticated
  USING (public.is_superadmin());

-- ------------------------------------------------------------------------------
-- COMPETITION_RESULTS:
-- ------------------------------------------------------------------------------
-- Lectura: Pública (anon y authenticated)
CREATE POLICY "competition_results_select_all"
  ON public.competition_results FOR SELECT
  TO anon, authenticated
  USING (true);

-- Inserción / Actualización / Eliminación: Superadmin y Admin
CREATE POLICY "competition_results_modify_admin"
  ON public.competition_results FOR ALL
  TO authenticated
  USING (public.is_admin_or_superadmin())
  WITH CHECK (public.is_admin_or_superadmin());
