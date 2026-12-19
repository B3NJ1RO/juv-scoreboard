import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { UserRole } from '@/types';
import { useAuth } from '@/hooks';
import { getRouteAccess } from '@/services/supabase';
import { LoadingScreen } from '@/components/common';

export interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Roles autorizados para esta ruta. Si se omite, basta sesión válida. */
  allowedRoles?: readonly UserRole[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
}) => {
  const { isConfigured, isLoading, isAuthenticated, role } = useAuth();
  const location = useLocation();

  const decision = getRouteAccess({
    isConfigured,
    isLoading,
    isAuthenticated,
    role,
    allowedRoles,
  });

  if (decision === 'loading') {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <LoadingScreen
          message="Verificando sesión..."
          submessage="Validando credenciales con Supabase Auth"
        />
      </div>
    );
  }

  if (decision === 'redirect-login') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (decision === 'redirect-forbidden') {
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};
