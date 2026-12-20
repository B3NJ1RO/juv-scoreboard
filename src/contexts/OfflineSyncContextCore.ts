import { createContext } from 'react';
import type { OfflineSyncState } from '@/services/offline';
import type {
  QueueRecordBulkScoreInput,
  QueueRecordScoreInput,
  QueueUndoMovementInput,
  RecordBulkScoreOperation,
  RecordScoreOperation,
  SyncRunResult,
  UndoMovementOperation,
  OutboxOperation,
} from '@/services/offline';

export interface OfflineSyncContextType {
  isConfigured: boolean;
  isOnline: boolean;
  syncState: OfflineSyncState;
  syncNow: () => Promise<SyncRunResult>;
  queueRecordScore: (
    input: QueueRecordScoreInput
  ) => Promise<RecordScoreOperation>;
  queueRecordBulkScore: (
    input: QueueRecordBulkScoreInput
  ) => Promise<RecordBulkScoreOperation>;
  queueUndoMovement: (
    input: QueueUndoMovementInput
  ) => Promise<UndoMovementOperation>;
  cancelPendingMovement: (
    movementId: string
  ) => Promise<OutboxOperation | null>;
  retryConflict: (operationId: string) => Promise<boolean>;
  discardConflict: (operationId: string) => Promise<boolean>;
  refreshState: () => Promise<OfflineSyncState>;
}

export const OfflineSyncContext = createContext<
  OfflineSyncContextType | undefined
>(undefined);
