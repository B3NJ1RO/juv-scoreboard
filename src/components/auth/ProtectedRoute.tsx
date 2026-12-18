import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks';
import { getRouteAccess } from '@/services/supabase';
import { LoadingScreen } from '@/components/common';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isConfigured, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  const decision = getRouteAccess({ isConfigured, isLoading, isAuthenticated });

  if (decision === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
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

  return <>{children}</>;
};
