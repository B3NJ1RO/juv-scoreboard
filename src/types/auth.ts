import type { ProfileRow } from './database';

export type UserRole = 'Superadmin' | 'Admin' | 'Helper' | 'Observer';

export interface User {
  id: string;
  name: string;
  role: UserRole;
  email?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  isActive: boolean;
}

export interface RolePermissions {
  canManageCompetitions: boolean;
  canManageGroups: boolean;
  canRecordPoints: boolean;
  canUndoMovements: boolean;
  canManageUsers: boolean;
  canViewAudits: boolean;
  canChangeSettings: boolean;
  canClearHistory: boolean;
  canPlayTuttiFrutti: boolean;
}

export interface AuthState {
  user: AuthUser | null;
  profile: ProfileRow | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

export interface AuthCredentials {
  email: string;
  password?: string;
}
