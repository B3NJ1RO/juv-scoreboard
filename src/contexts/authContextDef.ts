import { createContext } from 'react';
import type { AuthUser, ProfileRow, RolePermissions, UserRole } from '@/types';

export interface AuthContextType {
  user: AuthUser | null;
  profile: ProfileRow | null;
  role: UserRole;
  permissions: RolePermissions;
  isAuthenticated: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password?: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  setSimulatedRole: (role: UserRole) => void;
  can: (action: keyof RolePermissions) => boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
