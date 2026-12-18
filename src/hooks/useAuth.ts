import { useContext } from 'react';
import { AuthContext, type AuthContextType } from '@/contexts/authContextDef';

export type { AuthContextType } from '@/contexts/authContextDef';

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser utilizado dentro de un AuthProvider');
  }
  return context;
}
