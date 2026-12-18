import { describe, it, expect } from 'vitest';
import { AuthService } from '@/services/supabase/auth';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import type { ProfileRow } from '@/types';
import { isSupabaseConfigured } from '@/services/supabase/client';

describe('Supabase - AuthService & Adaptadores de Autenticación', () => {
  const authService = new AuthService();

  const mockSupabaseUser: SupabaseAuthUser = {
    id: 'user-uuid-1234',
    app_metadata: {},
    user_metadata: { full_name: 'Juan Pérez' },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'juan@example.com',
  };

  const mockProfile: ProfileRow = {
    id: 'user-uuid-1234',
    email: 'juan@example.com',
    full_name: 'Juan Pérez',
    role: 'Admin',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  describe('1. Transformación de Usuario (toAuthUser)', () => {
    it('debe transformar correctamente un usuario y su perfil asociado', () => {
      const authUser = authService.toAuthUser(mockSupabaseUser, mockProfile);

      expect(authUser.id).toBe('user-uuid-1234');
      expect(authUser.email).toBe('juan@example.com');
      expect(authUser.role).toBe('Admin');
      expect(authUser.fullName).toBe('Juan Pérez');
      expect(authUser.isActive).toBe(true);
    });

    it('debe asignar por defecto el rol "Observer" si el perfil aún no existe', () => {
      const authUser = authService.toAuthUser(mockSupabaseUser, null);

      expect(authUser.role).toBe('Observer');
      expect(authUser.fullName).toBe('Juan Pérez');
    });

    it('debe inferir el nombre del correo si falta en metadatos y perfil', () => {
      const minimalUser: SupabaseAuthUser = {
        id: 'user-min',
        app_metadata: {},
        user_metadata: {},
        aud: 'authenticated',
        created_at: '2026-01-01T00:00:00Z',
        email: 'observador@test.com',
      };

      const authUser = authService.toAuthUser(minimalUser, null);
      expect(authUser.email).toBe('observador@test.com');
      expect(authUser.role).toBe('Observer');
    });
  });

  describe('2. Control de Acceso en updateUserRole', () => {
    it('debe rechazar la modificación de roles si quien ejecuta no es Superadmin', async () => {
      const result = await authService.updateUserRole(
        'Admin',
        'user-admin',
        'user-target',
        'Superadmin'
      );

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('Solo los usuarios con rol Superadmin');
    });

    it('debe rechazar que un Superadmin se degrade a sí mismo', async () => {
      const result = await authService.updateUserRole(
        'Superadmin',
        'super-1',
        'super-1',
        'Helper'
      );

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain('No puedes revocar tus propios privilegios');
    });
  });

  describe('3. Detección de Configuración de Entorno', () => {
    it('isSupabaseConfigured() debe retornar booleano válido', () => {
      const configured = isSupabaseConfigured();
      expect(typeof configured).toBe('boolean');
    });
  });
});
