import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProfileRow, UserRole } from '@/types/database';
import { useAuth } from '@/hooks/useAuth';
import {
  competitionDataService,
  isSupabaseConfigured,
  userAdminService,
} from '@/services/supabase';
import {
  validateActiveToggle,
  validateCreateUserInput,
  validateRoleAssignment,
} from '@/domain/users';
import {
  readDemoScoreboardStore,
  writeDemoScoreboardStore,
} from '@/utils';

export interface AdminUsersActionResult {
  success: boolean;
  error?: string;
}

export interface AdminUsersState {
  profiles: ProfileRow[];
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createUser: (payload: {
    email: string;
    password: string;
    fullName?: string;
    role: Exclude<UserRole, 'Observer'>;
  }) => Promise<AdminUsersActionResult>;
  updateUserRole: (payload: {
    userId: string;
    role: UserRole;
  }) => Promise<AdminUsersActionResult>;
  setUserActive: (payload: {
    userId: string;
    isActive: boolean;
  }) => Promise<AdminUsersActionResult>;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function sortProfiles(profiles: ProfileRow[]): ProfileRow[] {
  return [...profiles].sort((a, b) => a.email.localeCompare(b.email));
}

function makeDemoUserId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `demo-user-${crypto.randomUUID()}`;
  }
  return `demo-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useAdminUsers(): AdminUsersState {
  const { user, permissions } = useAuth();
  const isConfigured = isSupabaseConfigured();
  const actorId = user?.id ?? 'demo-operator';

  const [profiles, setProfiles] = useState<ProfileRow[]>(() =>
    isConfigured
      ? []
      : sortProfiles(readDemoScoreboardStore().profiles)
  );
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const profilesRef = useRef(profiles);
  const permissionsRef = useRef(permissions);
  profilesRef.current = profiles;
  permissionsRef.current = permissions;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadProfiles = useCallback(async () => {
    if (!isConfigured) {
      if (mountedRef.current) {
        setProfiles(sortProfiles(readDemoScoreboardStore().profiles));
        setError(null);
        setIsLoading(false);
      }
      return;
    }

    setIsLoading(true);
    try {
      const loaded = await competitionDataService.getProfiles();
      if (!mountedRef.current) return;
      setProfiles(sortProfiles(loaded));
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudieron cargar los usuarios administrables.')
      );
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [isConfigured]);

  useEffect(() => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }
    void loadProfiles();
  }, [isConfigured, loadProfiles]);

  const refresh = useCallback(async () => {
    await loadProfiles();
  }, [loadProfiles]);

  const countOtherActiveSuperadmins = useCallback(
    (excludedUserId: string): number =>
      profilesRef.current.filter(
        (profile) =>
          profile.id !== excludedUserId &&
          profile.role === 'Superadmin' &&
          profile.is_active
      ).length,
    []
  );

  const createUser = useCallback<AdminUsersState['createUser']>(
    async ({ email, password, fullName, role }) => {
      if (!permissionsRef.current.canManageUsers) {
        return {
          success: false,
          error: 'Solo Superadmin puede crear usuarios privilegiados.',
        };
      }

      const validation = validateCreateUserInput({
        email,
        password,
        fullName,
        role,
      });
      if (!validation.valid) {
        return { success: false, error: validation.error };
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (
        profilesRef.current.some(
          (profile) => profile.email.toLowerCase() === normalizedEmail
        )
      ) {
        return { success: false, error: 'Ya existe un usuario con ese correo.' };
      }

      setIsMutating(true);
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          const now = new Date().toISOString();
          const newProfile: ProfileRow = {
            id: makeDemoUserId(),
            email: normalizedEmail,
            full_name: fullName?.trim() || normalizedEmail,
            role,
            is_active: true,
            created_at: now,
            updated_at: now,
          };
          writeDemoScoreboardStore({
            ...store,
            profiles: [...store.profiles, newProfile],
          });
          if (mountedRef.current) {
            setProfiles((previous) => sortProfiles([...previous, newProfile]));
            setError(null);
          }
          return { success: true };
        }

        const { user: created, error: createError } =
          await userAdminService.createUser({
            email: normalizedEmail,
            password,
            fullName,
            role: role as Exclude<UserRole, 'Observer'>,
          });
        if (createError) {
          return { success: false, error: createError.message };
        }
        if (created) {
          setProfiles((previous) =>
            sortProfiles([
              ...previous.filter((profile) => profile.id !== created.id),
              created,
            ])
          );
        } else {
          await loadProfiles();
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo crear el usuario.'),
        };
      } finally {
        if (mountedRef.current) setIsMutating(false);
      }
    },
    [isConfigured, loadProfiles]
  );

  const updateUserRole = useCallback<AdminUsersState['updateUserRole']>(
    async ({ userId, role }) => {
      if (!permissionsRef.current.canManageUsers) {
        return {
          success: false,
          error: 'Solo Superadmin puede modificar roles.',
        };
      }

      const target = profilesRef.current.find(
        (profile) => profile.id === userId
      );
      if (!target) {
        return { success: false, error: 'El usuario indicado no existe.' };
      }

      const validation = validateRoleAssignment(
        actorId,
        userId,
        target.is_active,
        target.role,
        role,
        countOtherActiveSuperadmins(userId)
      );
      if (!validation.allowed) {
        return { success: false, error: validation.error };
      }

      setIsMutating(true);
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          const now = new Date().toISOString();
          writeDemoScoreboardStore({
            ...store,
            profiles: store.profiles.map((profile) =>
              profile.id === userId
                ? { ...profile, role, updated_at: now }
                : profile
            ),
          });
          if (mountedRef.current) {
            setProfiles((previous) =>
              sortProfiles(
                previous.map((profile) =>
                  profile.id === userId
                    ? { ...profile, role, updated_at: now }
                    : profile
                )
              )
            );
          }
          return { success: true };
        }

        const { user: updated, error: updateError } =
          await userAdminService.updateUserRole({ userId, role });
        if (updateError) {
          return { success: false, error: updateError.message };
        }
        if (updated) {
          setProfiles((previous) =>
            sortProfiles(
              previous.map((profile) =>
                profile.id === updated.id ? updated : profile
              )
            )
          );
        } else {
          await loadProfiles();
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo actualizar el rol.'),
        };
      } finally {
        if (mountedRef.current) setIsMutating(false);
      }
    },
    [actorId, countOtherActiveSuperadmins, isConfigured, loadProfiles]
  );

  const setUserActive = useCallback<AdminUsersState['setUserActive']>(
    async ({ userId, isActive }) => {
      if (!permissionsRef.current.canManageUsers) {
        return {
          success: false,
          error: 'Solo Superadmin puede activar o desactivar usuarios.',
        };
      }

      const toggleValidation = validateActiveToggle(actorId, userId, isActive);
      if (!toggleValidation.allowed) {
        return { success: false, error: toggleValidation.error };
      }

      const target = profilesRef.current.find(
        (profile) => profile.id === userId
      );
      if (!target) {
        return { success: false, error: 'El usuario indicado no existe.' };
      }

      if (
        target.role === 'Superadmin' &&
        target.is_active &&
        !isActive &&
        countOtherActiveSuperadmins(userId) <= 0
      ) {
        return {
          success: false,
          error: 'Debe permanecer al menos un Superadmin activo.',
        };
      }

      setIsMutating(true);
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          const now = new Date().toISOString();
          writeDemoScoreboardStore({
            ...store,
            profiles: store.profiles.map((profile) =>
              profile.id === userId
                ? { ...profile, is_active: isActive, updated_at: now }
                : profile
            ),
          });
          if (mountedRef.current) {
            setProfiles((previous) =>
              sortProfiles(
                previous.map((profile) =>
                  profile.id === userId
                    ? { ...profile, is_active: isActive, updated_at: now }
                    : profile
                )
              )
            );
          }
          return { success: true };
        }

        const { user: updated, error: updateError } =
          await userAdminService.setUserActive({ userId, isActive });
        if (updateError) {
          return { success: false, error: updateError.message };
        }
        if (updated) {
          setProfiles((previous) =>
            sortProfiles(
              previous.map((profile) =>
                profile.id === updated.id ? updated : profile
              )
            )
          );
        } else {
          await loadProfiles();
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo cambiar el estado del usuario.'),
        };
      } finally {
        if (mountedRef.current) setIsMutating(false);
      }
    },
    [actorId, countOtherActiveSuperadmins, isConfigured, loadProfiles]
  );

  return {
    profiles,
    isLoading,
    isMutating,
    error,
    refresh,
    createUser,
    updateUserRole,
    setUserActive,
  };
}
