import React, { useEffect, useState, useMemo, useCallback } from 'react';
import type { AuthUser, ProfileRow, RolePermissions, UserRole } from '@/types';
import {
  authService,
  getRolePermissions,
  isSupabaseConfigured,
} from '@/services/supabase';
import {
  clearCachedAuthSession,
  readCachedAuthSession,
  writeCachedAuthSession,
} from '@/utils/authCache';
import { AuthContext, type AuthContextType } from './authContextDef';

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isConfigured = isSupabaseConfigured();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [simulatedRole, setSimulatedRole] = useState<UserRole | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Cargar sesión inicial al montar
  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      if (!isConfigured) {
        if (isMounted) setIsLoading(false);
        return;
      }

      try {
        const session = await authService.getSession();
        const cached = readCachedAuthSession();
        if (session?.user && isMounted) {
          let userProfile: ProfileRow | null = null;
          try {
            userProfile = await authService.getProfile(session.user.id);
          } catch (err) {
            if (!isBrowserOffline()) throw err;
          }
          if (!userProfile && isBrowserOffline() && cached?.user.id === session.user.id) {
            userProfile = cached.profile;
          }
          const authUser = authService.toAuthUser(session.user, userProfile);
          const resolvedUser =
            !userProfile &&
            isBrowserOffline() &&
            cached?.user.id === session.user.id
              ? cached.user
              : authUser;
          if (isMounted) {
            setProfile(userProfile ?? (isBrowserOffline() ? cached?.profile ?? null : null));
            setUser(resolvedUser);
            if (userProfile) writeCachedAuthSession(authUser, userProfile);
          }
        } else if (isMounted) {
          if (isBrowserOffline() && cached) {
            setProfile(cached.profile);
            setUser(cached.user);
          } else if (!isBrowserOffline()) {
            clearCachedAuthSession();
          }
        }
      } catch (err) {
        console.warn('Error al verificar sesión de Supabase:', err);
        if (isMounted && isBrowserOffline()) {
          const cached = readCachedAuthSession();
          if (cached) {
            setProfile(cached.profile);
            setUser(cached.user);
          }
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void initAuth();

    // Escuchar eventos de cambio de sesión (login, logout, token refresh)
    const { unsubscribe } = authService.onAuthStateChange(async (event, session) => {
      if (!isMounted) return;

      if (session?.user) {
        let userProfile: ProfileRow | null = null;
        try {
          userProfile = await authService.getProfile(session.user.id);
        } catch {
          userProfile = null;
        }
        const cached = readCachedAuthSession();
        if (
          !userProfile &&
          isBrowserOffline() &&
          cached?.user.id === session.user.id
        ) {
          userProfile = cached.profile;
        }
        if (isMounted && session?.user) {
          const authUser = authService.toAuthUser(session.user, userProfile);
          const resolvedUser =
            !userProfile &&
            isBrowserOffline() &&
            cached?.user.id === session.user.id
              ? cached.user
              : authUser;
          setProfile(userProfile ?? (isBrowserOffline() ? cached?.profile ?? null : null));
          setUser(resolvedUser);
          if (userProfile) writeCachedAuthSession(authUser, userProfile);
        }
      } else {
        if (event === 'SIGNED_OUT') clearCachedAuthSession();
        if (isMounted) {
          setUser(null);
          setProfile(null);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [isConfigured]);

  const effectiveRole: UserRole = useMemo(() => {
    if (simulatedRole) return simulatedRole;
    if (!isConfigured) return 'Superadmin';
    return user?.role ?? 'Observer';
  }, [simulatedRole, isConfigured, user?.role]);

  const permissions = useMemo(() => {
    return getRolePermissions(effectiveRole);
  }, [effectiveRole]);

  const can = useCallback(
    (action: keyof RolePermissions): boolean => {
      return Boolean(permissions[action]);
    },
    [permissions]
  );

  const handleSignIn = useCallback(
    async (email: string, password?: string) => {
      setIsLoading(true);
      const res = await authService.signIn(email, password);
      if (res.user) {
        const prof = await authService.getProfile(res.user.id);
        const authUser = authService.toAuthUser(res.user, prof);
        setProfile(prof);
        setUser(authUser);
        writeCachedAuthSession(authUser, prof);
      }
      setIsLoading(false);
      return { error: res.error };
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    setIsLoading(true);
    await authService.signOut();
    clearCachedAuthSession();
    setUser(null);
    setProfile(null);
    setSimulatedRole(null);
    setIsLoading(false);
  }, []);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      profile,
      role: effectiveRole,
      permissions,
      isAuthenticated: Boolean(user),
      isLoading,
      isConfigured,
      signIn: handleSignIn,
      signOut: handleSignOut,
      setSimulatedRole,
      can,
    }),
    [
      user,
      profile,
      effectiveRole,
      permissions,
      isLoading,
      isConfigured,
      handleSignIn,
      handleSignOut,
      setSimulatedRole,
      can,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
