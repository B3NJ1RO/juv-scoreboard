import type {
  CompetitionRow,
  GroupRow,
  ProfileRow,
  ScoreMovementRow,
} from '@/types/database';

/**
 * Copia canónica confirmada por Supabase. Nunca contiene operaciones
 * optimistas: la proyección local se calcula superponiendo la cola outbox.
 */
export interface OfflineSnapshot {
  competitionId: string;
  competition: CompetitionRow;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  profiles: ProfileRow[];
  fetchedAt: string;
}

export interface RecordScorePayload {
  groupId: string;
  points: number;
  operationType: 'quick' | 'custom';
  reason: string | null;
}

export interface RecordBulkScorePayload {
  points: number;
  reason: string | null;
  /** Grupos activos observados al encolar; se usan para detectar conflictos. */
  targetGroupIds: string[];
}

export interface UndoMovementPayload {
  movementId: string;
}

export type OfflineOperationType =
  | 'record_score'
  | 'record_bulk_score'
  | 'undo_movement';

export type OutboxStatus = 'pending' | 'syncing' | 'conflict' | 'synced';

export interface SyncConflict {
  kind:
    | 'stale_epoch'
    | 'competition_missing'
    | 'competition_inactive'
    | 'group_missing'
    | 'group_inactive'
    | 'active_groups_changed'
    | 'movement_missing'
    | 'movement_already_undone'
    | 'movement_epoch_changed'
    | 'rejected_by_server';
  message: string;
  code: string | null;
  detectedAt: string;
  serverFetchedAt: string | null;
}

interface OutboxOperationBase {
  /** UUID generado por el cliente; también es la clave de idempotencia. */
  id: string;
  competitionId: string;
  operatorId: string;
  baseEpoch: number;
  status: OutboxStatus;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  conflict: SyncConflict | null;
  syncedAt: string | null;
  resultMovements: ScoreMovementRow[] | null;
}

export type RecordScoreOperation = OutboxOperationBase & {
  type: 'record_score';
  payload: RecordScorePayload;
};

export type RecordBulkScoreOperation = OutboxOperationBase & {
  type: 'record_bulk_score';
  payload: RecordBulkScorePayload;
};

export type UndoMovementOperation = OutboxOperationBase & {
  type: 'undo_movement';
  payload: UndoMovementPayload;
};

export type OutboxOperation =
  | RecordScoreOperation
  | RecordBulkScoreOperation
  | UndoMovementOperation;

export interface ProjectedScoreboard {
  competition: CompetitionRow | null;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  /** Movimientos locales que aún esperan confirmación del servidor. */
  pendingMovementIds: ReadonlySet<string>;
  /** Grupos con al menos una operación pendiente. */
  pendingGroupIds: ReadonlySet<string>;
  /** Operaciones activas (pending/syncing) reflejadas en la proyección. */
  appliedOperationIds: string[];
}

export interface OfflineSyncState {
  revision: number;
  isOnline: boolean;
  isSyncing: boolean;
  operatorId: string | null;
  operations: OutboxOperation[];
  pendingCount: number;
  syncingCount: number;
  conflictCount: number;
  queuedCount: number;
  syncedCount: number;
  nextRetryAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  lastRunAt: string | null;
}

export interface SyncRunResult {
  processed: number;
  synced: number;
  conflicts: number;
  pending: number;
  skippedReason?: 'offline' | 'no_operator' | 'already_running';
}

export interface SyncAdapter {
  recordScore(input: {
    operationId: string;
    groupId: string;
    points: number;
    operationType: 'quick' | 'custom';
    reason: string | null;
  }): Promise<ScoreMovementRow>;
  recordBulkScore(input: {
    operationId: string;
    competitionId: string;
    points: number;
    reason: string | null;
  }): Promise<ScoreMovementRow[]>;
  undoMovement(input: {
    operationId: string;
    movementId: string;
  }): Promise<ScoreMovementRow>;
  fetchSnapshot(competitionId: string): Promise<OfflineSnapshot | null>;
}
