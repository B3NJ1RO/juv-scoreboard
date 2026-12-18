import React, { useEffect, useState, useMemo, useCallback } from 'react';
import type { AuthUser, ProfileRow, RolePermissions, UserRole } from '@/types';
import {
  authService,
  getRolePermissions,
  isSupabaseConfigured,
} from '@/services/supabase';
import { AuthContext, type AuthContextType } from './authContextDef';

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
        if (session?.user && isMounted) {
          const userProfile = await authService.getProfile(session.user.id);
          if (isMounted) {
            setProfile(userProfile);
            setUser(authService.toAuthUser(session.user, userProfile));
          }
        }
      } catch (err) {
        console.warn('Error al verificar sesión de Supabase:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void initAuth();

    // Escuchar eventos de cambio de sesión (login, logout, token refresh)
    const { unsubscribe } = authService.onAuthStateChange(async (_event, session) => {
      if (!isMounted) return;

      if (session?.user) {
        const userProfile = await authService.getProfile(session.user.id);
        if (isMounted) {
          setProfile(userProfile);
          setUser(authService.toAuthUser(session.user, userProfile));
        }
      } else {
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
        setProfile(prof);
        setUser(authService.toAuthUser(res.user, prof));
      }
      setIsLoading(false);
      return { error: res.error };
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    setIsLoading(true);
    await authService.signOut();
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
