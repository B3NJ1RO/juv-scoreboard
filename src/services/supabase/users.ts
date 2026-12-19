import { getSupabaseClient, isSupabaseConfigured } from './client';
import type { ProfileRow, UserRole } from '@/types/database';
import type { UserRole as AuthUserRole } from '@/types';

export interface CreateManagedUserPayload {
  email: string;
  password: string;
  fullName?: string;
  role: Exclude<AuthUserRole, 'Observer'>;
}

export interface ManagedUserResult {
  user: ProfileRow | null;
  error: Error | null;
}

const FUNCTION_NAME = 'admin-manage-users';

export class UserAdminService {
  private async invoke(body: Record<string, unknown>): Promise<ManagedUserResult> {
    if (!isSupabaseConfigured()) {
      return { user: null, error: new Error('Supabase no está configurado') };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.functions.invoke(FUNCTION_NAME, {
      body,
    });

    if (error) {
      return { user: null, error: new Error(error.message) };
    }

    const payload = data as
      | { user?: ProfileRow; error?: string }
      | null;

    if (payload?.error) {
      return { user: null, error: new Error(payload.error) };
    }

    return { user: payload?.user ?? null, error: null };
  }

  async createUser(payload: CreateManagedUserPayload): Promise<ManagedUserResult> {
    return this.invoke({
      action: 'create',
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      fullName: payload.fullName?.trim() ?? '',
      role: payload.role,
    });
  }

  async updateUserRole(payload: {
    userId: string;
    role: UserRole;
  }): Promise<ManagedUserResult> {
    return this.invoke({
      action: 'update-role',
      userId: payload.userId,
      role: payload.role,
    });
  }

  async setUserActive(payload: {
    userId: string;
    isActive: boolean;
  }): Promise<ManagedUserResult> {
    return this.invoke({
      action: 'set-active',
      userId: payload.userId,
      isActive: payload.isActive,
    });
  }
}

export const userAdminService = new UserAdminService();
