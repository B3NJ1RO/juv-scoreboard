import { describe, it, expect } from 'vitest';
import {
  getRolePermissions,
  canModifyPrivileges,
  canAssignRole,
  ROLE_PERMISSIONS,
} from '@/services/supabase/permissions';
import type { UserRole } from '@/types';

describe('Supabase - Permisos y 4 Roles Fijos', () => {
  const roles: UserRole[] = ['Superadmin', 'Admin', 'Helper', 'Observer'];

  describe('1. Verificación de Matriz de Permisos por Rol', () => {
    it('debe tener definidos exactamente los 4 roles fijos requeridos', () => {
      expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual(roles.sort());
    });

    it('Superadmin: debe contar con todos los permisos operativos y de gestión', () => {
      const perms = getRolePermissions('Superadmin');
      expect(perms.canManageCompetitions).toBe(true);
      expect(perms.canManageGroups).toBe(true);
      expect(perms.canRecordPoints).toBe(true);
      expect(perms.canUndoMovements).toBe(true);
      expect(perms.canManageUsers).toBe(true);
      expect(perms.canViewAudits).toBe(true);
      expect(perms.canChangeSettings).toBe(true);
      expect(perms.canClearHistory).toBe(true);
      expect(perms.canPlayTuttiFrutti).toBe(true);
    });

    it('Admin: puede gestionar puntos, competencias y grupos, pero NO modificar roles ni usuarios', () => {
      const perms = getRolePermissions('Admin');
      expect(perms.canManageCompetitions).toBe(true);
      expect(perms.canManageGroups).toBe(true);
      expect(perms.canRecordPoints).toBe(true);
      expect(perms.canUndoMovements).toBe(true);
      expect(perms.canManageUsers).toBe(false);
      expect(perms.canViewAudits).toBe(true);
      expect(perms.canChangeSettings).toBe(true);
      expect(perms.canClearHistory).toBe(false);
      expect(perms.canPlayTuttiFrutti).toBe(true);
    });

    it('Helper: solo puede registrar puntos y ver auditoría; no puede revertir ni configurar', () => {
      const perms = getRolePermissions('Helper');
      expect(perms.canRecordPoints).toBe(true);
      expect(perms.canUndoMovements).toBe(false);
      expect(perms.canManageCompetitions).toBe(false);
      expect(perms.canManageGroups).toBe(false);
      expect(perms.canManageUsers).toBe(false);
      expect(perms.canChangeSettings).toBe(false);
      expect(perms.canViewAudits).toBe(true);
      expect(perms.canClearHistory).toBe(false);
      expect(perms.canPlayTuttiFrutti).toBe(true);
    });

    it('Observer: solo lectura de auditoría y marcador, sin permisos de mutación', () => {
      const perms = getRolePermissions('Observer');
      expect(perms.canRecordPoints).toBe(false);
      expect(perms.canUndoMovements).toBe(false);
      expect(perms.canManageCompetitions).toBe(false);
      expect(perms.canManageGroups).toBe(false);
      expect(perms.canManageUsers).toBe(false);
      expect(perms.canChangeSettings).toBe(false);
      expect(perms.canViewAudits).toBe(true);
      expect(perms.canClearHistory).toBe(false);
      expect(perms.canPlayTuttiFrutti).toBe(false);
    });
  });

  describe('2. Reglas de Protección contra Escalación de Privilegios', () => {
    it('solo Superadmin puede modificar privilegios (canModifyPrivileges)', () => {
      expect(canModifyPrivileges('Superadmin')).toBe(true);
      expect(canModifyPrivileges('Admin')).toBe(false);
      expect(canModifyPrivileges('Helper')).toBe(false);
      expect(canModifyPrivileges('Observer')).toBe(false);
    });

    it('un usuario Admin NO puede modificar roles ni elevar sus propios privilegios', () => {
      const resultSelf = canAssignRole('Admin', 'user-admin-1', 'user-admin-1', 'Superadmin');
      expect(resultSelf.allowed).toBe(false);
      expect(resultSelf.reason).toContain('Solo los usuarios con rol Superadmin');

      const resultOther = canAssignRole('Admin', 'user-admin-1', 'user-target-2', 'Helper');
      expect(resultOther.allowed).toBe(false);
    });

    it('un usuario Helper u Observer NO puede asignar ni modificar roles', () => {
      const helperResult = canAssignRole('Helper', 'user-helper-1', 'user-helper-1', 'Admin');
      expect(helperResult.allowed).toBe(false);

      const observerResult = canAssignRole('Observer', 'user-obs-1', 'user-obs-1', 'Superadmin');
      expect(observerResult.allowed).toBe(false);
    });

    it('Superadmin puede asignar cualquier rol a otro usuario', () => {
      const result = canAssignRole('Superadmin', 'super-1', 'target-user-2', 'Admin');
      expect(result.allowed).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    it('Superadmin no puede auto-degradar su propia sesión a un rol inferior', () => {
      const result = canAssignRole('Superadmin', 'super-1', 'super-1', 'Observer');
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('No puedes revocar tus propios privilegios');
    });
  });
});
