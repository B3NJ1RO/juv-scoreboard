export type RouteAccessDecision =
  | 'allow-demo'
  | 'loading'
  | 'redirect-login'
  | 'allow-authenticated';

export interface RouteAccessInput {
  isConfigured: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
}

/**
 * Decide el acceso a rutas administrativas:
 * - Sin Supabase configurado: modo demo (no rompe la app visual actual).
 * - Con Supabase y cargando: esperar verificación de sesión.
 * - Con Supabase y sin sesión: redirigir a /login.
 * - Con Supabase y sesión: permitir acceso autenticado.
 */
export function getRouteAccess({
  isConfigured,
  isLoading,
  isAuthenticated,
}: RouteAccessInput): RouteAccessDecision {
  if (!isConfigured) return 'allow-demo';
  if (isLoading) return 'loading';
  if (!isAuthenticated) return 'redirect-login';
  return 'allow-authenticated';
}

/**
 * Decide si un usuario ya autenticado que visita /login debe ser redirigido a /admin.
 */
export function shouldRedirectAuthenticatedFromLogin({
  isConfigured,
  isLoading,
  isAuthenticated,
}: RouteAccessInput): boolean {
  return isConfigured && !isLoading && isAuthenticated;
}
