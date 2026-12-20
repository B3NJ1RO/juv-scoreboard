import { useContext } from 'react';
import {
  OfflineSyncContext,
  type OfflineSyncContextType,
} from '@/contexts/OfflineSyncContextCore';

export function useOfflineSync(): OfflineSyncContextType {
  const context = useContext(OfflineSyncContext);
  if (!context) {
    throw new Error(
      'useOfflineSync debe ser utilizado dentro de un OfflineSyncProvider'
    );
  }
  return context;
}
