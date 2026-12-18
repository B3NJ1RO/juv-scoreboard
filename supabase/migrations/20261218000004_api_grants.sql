-- ==============================================================================
-- MIGRATION 004: Permisos Explícitos de API (GRANTS) - Defensa en profundidad
-- Funciona con o sin la opción "Grant API access to new tables automatically".
-- Las políticas RLS siguen siendo la autoridad final sobre filas y operaciones.
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- profiles: sin acceso anónimo; usuarios autenticados sujetos a RLS
REVOKE ALL ON TABLE public.profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

-- competitions
REVOKE ALL ON TABLE public.competitions FROM anon;
GRANT SELECT ON TABLE public.competitions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competitions TO authenticated;

-- groups
REVOKE ALL ON TABLE public.groups FROM anon;
GRANT SELECT ON TABLE public.groups TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.groups TO authenticated;

-- score_movements
REVOKE ALL ON TABLE public.score_movements FROM anon;
GRANT SELECT ON TABLE public.score_movements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.score_movements TO authenticated;

-- competition_results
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
