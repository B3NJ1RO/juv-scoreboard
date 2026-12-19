import type { UserRole } from '@/types/database';

export type RouteAccessDecision =
  | 'allow-demo'
  | 'loading'
  | 'redirect-login'
  | 'redirect-forbidden'
  | 'allow-authenticated';

export interface RouteAccessInput {
  isConfigured: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  role?: UserRole;
  allowedRoles?: readonly UserRole[];
}

/**
 * Decide el acceso a rutas administrativas:
 * - Sin Supabase configurado: modo demo (no rompe la app visual actual).
 * - Con Supabase y cargando: esperar verificación de sesión.
 * - Con Supabase y sin sesión: redirigir a /login.
 * - Con Supabase, sesión y rol no autorizado: redirigir al panel.
 * - Con Supabase y sesión autorizada: permitir acceso.
 */
export function getRouteAccess({
  isConfigured,
  isLoading,
  isAuthenticated,
  role,
  allowedRoles,
}: RouteAccessInput): RouteAccessDecision {
  if (!isConfigured) return 'allow-demo';
  if (isLoading) return 'loading';
  if (!isAuthenticated) return 'redirect-login';
  if (allowedRoles && allowedRoles.length > 0) {
    const effectiveRole: UserRole = role ?? 'Observer';
    if (!allowedRoles.includes(effectiveRole)) return 'redirect-forbidden';
  }
  return 'allow-authenticated';
}

/**
 * Decide si un usuario ya autenticado que visita /login debe ser redirigido a /admin.
 */
export function shouldRedirectAuthenticatedFromLogin({
  isConfigured,
  isLoading,
  isAuthenticated,
}: Omit<RouteAccessInput, 'role' | 'allowedRoles'>): boolean {
  return isConfigured && !isLoading && isAuthenticated;
}
