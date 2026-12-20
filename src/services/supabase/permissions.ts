import type { RolePermissions, UserRole } from '@/types';

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  Superadmin: {
    canManageCompetitions: true,
    canManageGroups: true,
    canRecordPoints: true,
    canUndoMovements: true,
    canManageUsers: true,
    canViewAudits: true,
    canChangeSettings: true,
    canClearHistory: true, // Solo Superadmin puede eliminar el historial de movimientos
    canPlayTuttiFrutti: true,
  },
  Admin: {
    canManageCompetitions: true,
    canManageGroups: true,
    canRecordPoints: true,
    canUndoMovements: true,
    canManageUsers: false, // Solo Superadmin puede gestionar usuarios y roles
    canViewAudits: true,
    canChangeSettings: true,
    canClearHistory: false,
    canPlayTuttiFrutti: true,
  },
  Helper: {
    canManageCompetitions: false,
    canManageGroups: false,
    canRecordPoints: true, // Entrada rápida y personalizada de puntos en estaciones de juego
    canUndoMovements: false, // Reversión restringida a Admin y Superadmin
    canManageUsers: false,
    canViewAudits: true,
    canChangeSettings: false,
    canClearHistory: false,
    canPlayTuttiFrutti: true,
  },
  Observer: {
    canManageCompetitions: false,
    canManageGroups: false,
    canRecordPoints: false,
    canUndoMovements: false,
    canManageUsers: false,
    canViewAudits: true, // Modo lectura para auditoría y visualización
    canChangeSettings: false,
    canClearHistory: false,
    canPlayTuttiFrutti: false,
  },
};

/**
 * Obtiene el conjunto de permisos operativos asociados a un rol específico.
 */
export function getRolePermissions(role: UserRole): RolePermissions {
  return ROLE_PERMISSIONS[role] ?? ROLE_PERMISSIONS.Observer;
}

/**
 * Valida si un rol tiene autorización para modificar privilegios o asignar roles.
 * REGLA ESTRICTA DE SEGURIDAD: Únicamente 'Superadmin' puede modificar roles.
 * Un usuario con rol Admin, Helper u Observer NUNCA puede modificar privilegios.
 */
export function canModifyPrivileges(actorRole: UserRole): boolean {
  return actorRole === 'Superadmin';
}

/**
 * Valida si un usuario actor puede cambiar el rol de un usuario objetivo.
 * Regla:
 * 1. Solo un Superadmin puede asignar roles.
 * 2. Un usuario ordinario nunca puede elevarse a sí mismo sus privilegios.
 */
export function canAssignRole(
  actorRole: UserRole,
  actorUserId: string,
  targetUserId: string,
  newRole: UserRole
): { allowed: boolean; reason?: string } {
  if (actorRole !== 'Superadmin') {
    return {
      allowed: false,
      reason: 'Solo los usuarios con rol Superadmin tienen autorización para modificar privilegios.',
    };
  }

  // Prevenir que un Superadmin se degrade a sí mismo accidentalmente si no se desea
  if (actorUserId === targetUserId && newRole !== 'Superadmin') {
    return {
      allowed: false,
      reason: 'No puedes revocar tus propios privilegios de Superadmin desde tu sesión activa.',
    };
  }

  return { allowed: true };
}
