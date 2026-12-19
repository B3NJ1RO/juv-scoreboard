import { describe, it, expect } from 'vitest';
import {
  getRouteAccess,
  shouldRedirectAuthenticatedFromLogin,
} from '@/services/supabase/access';

describe('getRouteAccess', () => {
  it('permite modo demo cuando Supabase no está configurado', () => {
    expect(
      getRouteAccess({ isConfigured: false, isLoading: false, isAuthenticated: false })
    ).toBe('allow-demo');
    expect(
      getRouteAccess({ isConfigured: false, isLoading: true, isAuthenticated: true })
    ).toBe('allow-demo');
  });

  it('espera mientras se verifica la sesión', () => {
    expect(
      getRouteAccess({ isConfigured: true, isLoading: true, isAuthenticated: false })
    ).toBe('loading');
    expect(
      getRouteAccess({ isConfigured: true, isLoading: true, isAuthenticated: true })
    ).toBe('loading');
  });

  it('redirige a login cuando Supabase está configurado y no hay sesión', () => {
    expect(
      getRouteAccess({ isConfigured: true, isLoading: false, isAuthenticated: false })
    ).toBe('redirect-login');
  });

  it('permite acceso autenticado con Supabase configurado y sesión activa', () => {
    expect(
      getRouteAccess({ isConfigured: true, isLoading: false, isAuthenticated: true })
    ).toBe('allow-authenticated');
  });

  it('restringe rutas según los roles autorizados cuando se especifican', () => {
    expect(
      getRouteAccess({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
        role: 'Superadmin',
        allowedRoles: ['Superadmin'],
      })
    ).toBe('allow-authenticated');

    expect(
      getRouteAccess({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
        role: 'Admin',
        allowedRoles: ['Superadmin'],
      })
    ).toBe('redirect-forbidden');

    expect(
      getRouteAccess({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
        role: 'Admin',
        allowedRoles: ['Superadmin', 'Admin'],
      })
    ).toBe('allow-authenticated');

    expect(
      getRouteAccess({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
        role: 'Observer',
        allowedRoles: ['Superadmin', 'Admin'],
      })
    ).toBe('redirect-forbidden');

    expect(
      getRouteAccess({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
        allowedRoles: ['Superadmin'],
      })
    ).toBe('redirect-forbidden');

    expect(
      getRouteAccess({
        isConfigured: false,
        isLoading: false,
        isAuthenticated: false,
        role: 'Observer',
        allowedRoles: ['Superadmin'],
      })
    ).toBe('allow-demo');
  });
});

describe('shouldRedirectAuthenticatedFromLogin', () => {
  it('no redirige en modo demo', () => {
    expect(
      shouldRedirectAuthenticatedFromLogin({
        isConfigured: false,
        isLoading: false,
        isAuthenticated: true,
      })
    ).toBe(false);
  });

  it('no redirige mientras se verifica la sesión', () => {
    expect(
      shouldRedirectAuthenticatedFromLogin({
        isConfigured: true,
        isLoading: true,
        isAuthenticated: true,
      })
    ).toBe(false);
  });

  it('no redirige si no hay sesión', () => {
    expect(
      shouldRedirectAuthenticatedFromLogin({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: false,
      })
    ).toBe(false);
  });

  it('redirige solo cuando Supabase está configurado, terminó la carga y hay sesión', () => {
    expect(
      shouldRedirectAuthenticatedFromLogin({
        isConfigured: true,
        isLoading: false,
        isAuthenticated: true,
      })
    ).toBe(true);
  });
});
