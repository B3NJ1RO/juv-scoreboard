import type { UserRole } from '@/types';

export const PRIVILEGED_USER_ROLES: readonly UserRole[] = [
  'Helper',
  'Admin',
  'Superadmin',
] as const;

export const ALL_USER_ROLES: readonly UserRole[] = [
  'Superadmin',
  'Admin',
  'Helper',
  'Observer',
] as const;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 254;
}

export interface CreateUserValidation {
  valid: boolean;
  error?: string;
}

export function validateCreateUserInput(input: {
  email: string;
  password: string;
  fullName?: string;
  role: UserRole;
}): CreateUserValidation {
  if (!isValidEmail(input.email)) {
    return { valid: false, error: 'Ingresa un correo electrónico válido.' };
  }
  if (input.password.length < 8) {
    return {
      valid: false,
      error: 'La contraseña debe tener al menos 8 caracteres.',
    };
  }
  if (!PRIVILEGED_USER_ROLES.includes(input.role)) {
    return {
      valid: false,
      error: 'El rol debe ser Helper, Admin o Superadmin.',
    };
  }
  if ((input.fullName ?? '').trim().length > 120) {
    return {
      valid: false,
      error: 'El nombre no puede superar 120 caracteres.',
    };
  }
  return { valid: true };
}

export function validateRoleAssignment(
  actorUserId: string,
  targetUserId: string,
  targetIsActive: boolean,
  targetRole: UserRole,
  newRole: UserRole,
  otherActiveSuperadmins: number
): { allowed: boolean; error?: string } {
  if (!ALL_USER_ROLES.includes(newRole)) {
    return { allowed: false, error: 'Rol no válido.' };
  }
  if (actorUserId === targetUserId && newRole !== 'Superadmin') {
    return {
      allowed: false,
      error: 'No puedes revocar tus propios privilegios de Superadmin.',
    };
  }
  if (
    targetRole === 'Superadmin' &&
    targetIsActive &&
    newRole !== 'Superadmin' &&
    otherActiveSuperadmins <= 0
  ) {
    return {
      allowed: false,
      error: 'Debe permanecer al menos un Superadmin activo.',
    };
  }
  return { allowed: true };
}

export function validateActiveToggle(
  actorUserId: string,
  targetUserId: string,
  nextActive: boolean
): { allowed: boolean; error?: string } {
  if (actorUserId === targetUserId && !nextActive) {
    return {
      allowed: false,
      error: 'No puedes desactivar tu propia cuenta.',
    };
  }
  return { allowed: true };
}

export function canManageUsersRole(role: UserRole): boolean {
  return role === 'Superadmin';
}
