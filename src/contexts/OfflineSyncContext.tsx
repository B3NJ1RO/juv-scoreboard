import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  attachOfflineNetworkListeners,
  getBrowserOnlineState,
  offlineSyncEngine,
  type OfflineSyncState,
  type QueueRecordBulkScoreInput,
  type QueueRecordScoreInput,
  type QueueUndoMovementInput,
} from '@/services/offline';
import {
  OfflineSyncContext,
  type OfflineSyncContextType,
} from './OfflineSyncContextCore';

export const OfflineSyncProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, isConfigured } = useAuth();
  const [syncState, setSyncState] = useState<OfflineSyncState>(() =>
    offlineSyncEngine.getState()
  );
  const isOnlineRef = useRef<boolean>(getBrowserOnlineState());

  useEffect(() => {
    const unsubscribe = offlineSyncEngine.subscribe((nextState) => {
      isOnlineRef.current = nextState.isOnline;
      setSyncState(nextState);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    isOnlineRef.current = getBrowserOnlineState();
    void offlineSyncEngine.setNetworkOnline(isOnlineRef.current);
    const detach = attachOfflineNetworkListeners();
    return () => detach();
  }, []);

  useEffect(() => {
    const operatorId = user?.id ?? null;
    void offlineSyncEngine
      .setOperatorId(operatorId)
      .then(() => {
        if (operatorId && getBrowserOnlineState()) {
          return offlineSyncEngine.syncNow();
        }
        return undefined;
      })
      .catch(() => {});
  }, [user?.id]);

  const runIfOnline = useCallback(() => {
    if (getBrowserOnlineState()) {
      void offlineSyncEngine.syncNow().catch(() => {});
    }
  }, []);

  const syncNow = useCallback(async () => {
    return offlineSyncEngine.syncNow();
  }, []);

  const queueRecordScore = useCallback(
    async (input: QueueRecordScoreInput) => {
      const operation = await offlineSyncEngine.queueRecordScore(input);
      runIfOnline();
      return operation;
    },
    [runIfOnline]
  );

  const queueRecordBulkScore = useCallback(
    async (input: QueueRecordBulkScoreInput) => {
      const operation = await offlineSyncEngine.queueRecordBulkScore(input);
      runIfOnline();
      return operation;
    },
    [runIfOnline]
  );

  const queueUndoMovement = useCallback(
    async (input: QueueUndoMovementInput) => {
      const operation = await offlineSyncEngine.queueUndoMovement(input);
      runIfOnline();
      return operation;
    },
    [runIfOnline]
  );

  const cancelPendingMovement = useCallback(
    (movementId: string) =>
      offlineSyncEngine.cancelPendingMovement(movementId),
    []
  );

  const retryConflict = useCallback(
    async (operationId: string) => {
      const resolved = await offlineSyncEngine.resolveConflict(
        operationId,
        'retry'
      );
      if (resolved) runIfOnline();
      return resolved;
    },
    [runIfOnline]
  );

  const discardConflict = useCallback(
    async (operationId: string) => {
      return offlineSyncEngine.resolveConflict(operationId, 'discard');
    },
    []
  );

  const refreshState = useCallback(async () => {
    return offlineSyncEngine.refreshState();
  }, []);

  const value = useMemo<OfflineSyncContextType>(
    () => ({
      isConfigured,
      isOnline: syncState.isOnline,
      syncState,
      syncNow,
      queueRecordScore,
      queueRecordBulkScore,
      queueUndoMovement,
      cancelPendingMovement,
      retryConflict,
      discardConflict,
      refreshState,
    }),
    [
      isConfigured,
      syncState,
      syncNow,
      queueRecordScore,
      queueRecordBulkScore,
      queueUndoMovement,
      cancelPendingMovement,
      retryConflict,
      discardConflict,
      refreshState,
    ]
  );

  return (
    <OfflineSyncContext.Provider value={value}>
      {children}
    </OfflineSyncContext.Provider>
  );
};
