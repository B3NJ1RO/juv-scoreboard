import { describe, expect, it } from 'vitest';
import {
  canManageUsersRole,
  isValidEmail,
  validateActiveToggle,
  validateCreateUserInput,
  validateRoleAssignment,
} from '@/domain/users';

describe('Validación de cuentas privilegiadas', () => {
  it('valida correo, contraseña y rol permitido al crear usuarios', () => {
    expect(isValidEmail('operador@ejemplo.com')).toBe(true);
    expect(isValidEmail('operador@')).toBe(false);
    expect(isValidEmail(' sin-arroba.com ')).toBe(false);

    expect(
      validateCreateUserInput({
        email: 'nuevo@ejemplo.com',
        password: 'secreto123',
        fullName: 'Nuevo Operador',
        role: 'Admin',
      })
    ).toEqual({ valid: true });

    expect(
      validateCreateUserInput({
        email: 'nuevo@ejemplo.com',
        password: 'corta',
        fullName: '',
        role: 'Helper',
      }).valid
    ).toBe(false);

    expect(
      validateCreateUserInput({
        email: 'nuevo@ejemplo.com',
        password: 'secreto123',
        fullName: '',
        role: 'Observer',
      }).valid
    ).toBe(false);

    expect(
      validateCreateUserInput({
        email: 'invalido',
        password: 'secreto123',
        fullName: '',
        role: 'Helper',
      }).valid
    ).toBe(false);
  });

  it('impide que el Superadmin revoque sus propios privilegios', () => {
    expect(
      validateRoleAssignment('user-1', 'user-1', true, 'Superadmin', 'Admin', 1)
    ).toMatchObject({ allowed: false });

    expect(
      validateRoleAssignment('user-1', 'user-1', true, 'Superadmin', 'Superadmin', 0)
    ).toEqual({ allowed: true });
  });

  it('protege al menos un Superadmin activo al cambiar rol o desactivar', () => {
    expect(
      validateRoleAssignment('super-1', 'super-2', true, 'Superadmin', 'Admin', 0)
    ).toMatchObject({ allowed: false });
    expect(
      validateRoleAssignment('super-1', 'super-2', true, 'Superadmin', 'Admin', 1)
    ).toEqual({ allowed: true });
    expect(
      validateRoleAssignment('super-1', 'super-2', false, 'Superadmin', 'Admin', 0)
    ).toEqual({ allowed: true });

    expect(validateActiveToggle('super-1', 'super-1', false)).toMatchObject({
      allowed: false,
    });
    expect(validateActiveToggle('super-1', 'super-2', false)).toEqual({
      allowed: true,
    });
  });

  it('solo Superadmin puede gestionar usuarios', () => {
    expect(canManageUsersRole('Superadmin')).toBe(true);
    expect(canManageUsersRole('Admin')).toBe(false);
    expect(canManageUsersRole('Helper')).toBe(false);
    expect(canManageUsersRole('Observer')).toBe(false);
  });
});
