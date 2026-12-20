import type {
  GroupRow,
  ScoreMovementRow,
} from '@/types/database';
import type { OfflineRepository } from './repository';
import {
  mergeServerMovementsIntoSnapshot,
  projectScoreboard,
} from './projection';
import {
  classifySyncFailure,
  computeRetryDelayMs,
  conflictFromFailure,
  SYNC_SYNCING_LEASE_MS,
} from './retry';
import type {
  OfflineSnapshot,
  OfflineSyncState,
  OutboxOperation,
  ProjectedScoreboard,
  RecordBulkScoreOperation,
  RecordScoreOperation,
  SyncAdapter,
  SyncConflict,
  SyncRunResult,
  UndoMovementOperation,
} from './types';

export interface SyncEngineOptions {
  repository: OfflineRepository;
  adapter: SyncAdapter;
  now?: () => Date;
  createId?: () => string;
  scheduleTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export type SyncStateListener = (state: OfflineSyncState) => void;

function defaultCreateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

const EMPTY_STATE: OfflineSyncState = {
  revision: 0,
  isOnline: true,
  isSyncing: false,
  operatorId: null,
  operations: [],
  pendingCount: 0,
  syncingCount: 0,
  conflictCount: 0,
  queuedCount: 0,
  syncedCount: 0,
  nextRetryAt: null,
  lastSyncedAt: null,
  lastError: null,
  lastRunAt: null,
};

export interface QueueRecordScoreInput {
  operationId?: string;
  competitionId: string;
  baseEpoch: number;
  groupId: string;
  points: number;
  operationType: 'quick' | 'custom';
  reason?: string | null;
  createdAt?: string;
}

export interface QueueRecordBulkScoreInput {
  operationId?: string;
  competitionId: string;
  baseEpoch: number;
  points: number;
  reason?: string | null;
  targetGroupIds: string[];
  createdAt?: string;
}

export interface QueueUndoMovementInput {
  operationId?: string;
  competitionId: string;
  baseEpoch: number;
  movementId: string;
  createdAt?: string;
}

export class OfflineSyncEngine {
  private readonly repository: OfflineRepository;
  private readonly adapter: SyncAdapter;
  private readonly now: () => Date;
  private readonly createId: () => string;
  private readonly scheduleTimer: (
    callback: () => void,
    ms: number
  ) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  private readonly listeners = new Set<SyncStateListener>();
  private state: OfflineSyncState = { ...EMPTY_STATE };
  private online = true;
  private operatorId: string | null = null;
  private runLock: Promise<SyncRunResult> | null = null;
  private retryTimer: unknown = null;
  private lastRunAt: string | null = null;

  constructor(options: SyncEngineOptions) {
    this.repository = options.repository;
    this.adapter = options.adapter;
    this.now = options.now ?? (() => new Date());
    this.createId = options.createId ?? defaultCreateId;
    this.scheduleTimer =
      options.scheduleTimer ??
      ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer =
      options.clearTimer ??
      ((handle) => {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
      });
  }

  getState(): OfflineSyncState {
    return this.state;
  }

  subscribe(listener: SyncStateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  async refreshState(): Promise<OfflineSyncState> {
    const allOperations = await this.repository.listOperations();
    const operations = this.operatorId
      ? allOperations.filter(
          (operation) => operation.operatorId === this.operatorId
        )
      : [];

    const pending = operations.filter((op) => op.status === 'pending');
    const syncing = operations.filter((op) => op.status === 'syncing');
    const conflicts = operations.filter((op) => op.status === 'conflict');
    const synced = operations.filter((op) => op.status === 'synced');

    const nextRetryAt =
      pending
        .map((op) => op.nextAttemptAt)
        .filter((value): value is string => Boolean(value))
        .sort()[0] ?? null;

    const lastSyncedAt =
      synced
        .map((op) => op.syncedAt)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) ?? null;

    const errorOperation = [...operations]
      .filter((op) => Boolean(op.lastError))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

    this.state = {
      ...this.state,
      revision: this.state.revision + 1,
      isOnline: this.online,
      isSyncing: Boolean(this.runLock),
      operatorId: this.operatorId,
      operations,
      pendingCount: pending.length,
      syncingCount: syncing.length,
      conflictCount: conflicts.length,
      queuedCount: pending.length + syncing.length,
      syncedCount: synced.length,
      nextRetryAt,
      lastSyncedAt,
      lastError: errorOperation?.lastError ?? null,
      lastRunAt: this.lastRunAt,
    };
    this.emit();
    return this.state;
  }

  getProjection(snapshot: OfflineSnapshot | null): ProjectedScoreboard {
    return projectScoreboard(snapshot, this.state.operations);
  }

  async setNetworkOnline(online: boolean): Promise<void> {
    this.online = online;
    await this.refreshState();
  }

  async setOperatorId(operatorId: string | null): Promise<void> {
    this.operatorId = operatorId;
    await this.refreshState();
  }

  private requireOperatorId(): string {
    if (!this.operatorId) {
      throw new Error(
        'Se requiere una sesión autenticada para encolar operaciones offline.'
      );
    }
    return this.operatorId;
  }

  private async buildBaseOperation(input: {
    operationId?: string;
    competitionId: string;
    baseEpoch: number;
    createdAt?: string;
  }): Promise<Pick<
    OutboxOperation,
    | 'id'
    | 'competitionId'
    | 'operatorId'
    | 'baseEpoch'
    | 'status'
    | 'createdAt'
    | 'updatedAt'
    | 'attempts'
    | 'nextAttemptAt'
    | 'lastError'
    | 'conflict'
    | 'syncedAt'
    | 'resultMovements'
  >> {
    const nowIso = this.now().toISOString();
    return {
      id: input.operationId ?? this.createId(),
      competitionId: input.competitionId,
      operatorId: this.requireOperatorId(),
      baseEpoch: input.baseEpoch,
      status: 'pending',
      createdAt: input.createdAt ?? nowIso,
      updatedAt: nowIso,
      attempts: 0,
      nextAttemptAt: nowIso,
      lastError: null,
      conflict: null,
      syncedAt: null,
      resultMovements: null,
    };
  }

  async queueRecordScore(
    input: QueueRecordScoreInput
  ): Promise<RecordScoreOperation> {
    const base = await this.buildBaseOperation(input);
    const operation: RecordScoreOperation = {
      ...base,
      type: 'record_score',
      payload: {
        groupId: input.groupId,
        points: input.points,
        operationType: input.operationType,
        reason: input.reason?.trim() || null,
      },
    };
    const { operation: stored } = await this.repository.enqueueOperation(
      operation
    );
    await this.refreshState();
    return stored as RecordScoreOperation;
  }

  async queueRecordBulkScore(
    input: QueueRecordBulkScoreInput
  ): Promise<RecordBulkScoreOperation> {
    const base = await this.buildBaseOperation(input);
    const operation: RecordBulkScoreOperation = {
      ...base,
      type: 'record_bulk_score',
      payload: {
        points: input.points,
        reason: input.reason?.trim() || null,
        targetGroupIds: [...new Set(input.targetGroupIds)],
      },
    };
    const { operation: stored } = await this.repository.enqueueOperation(
      operation
    );
    await this.refreshState();
    return stored as RecordBulkScoreOperation;
  }

  async queueUndoMovement(
    input: QueueUndoMovementInput
  ): Promise<UndoMovementOperation> {
    const base = await this.buildBaseOperation(input);
    const operation: UndoMovementOperation = {
      ...base,
      type: 'undo_movement',
      payload: { movementId: input.movementId },
    };
    const { operation: stored } = await this.repository.enqueueOperation(
      operation
    );
    await this.refreshState();
    return stored as UndoMovementOperation;
  }

  /**
   * Cancela una operación todavía no confirmada. Si corresponde a un
   * movimiento local pendiente, permite "deshacer" sin llegar al servidor.
   */
  async cancelPendingMovement(
    movementId: string
  ): Promise<OutboxOperation | null> {
    if (!this.operatorId) return null;
    const operations = await this.repository.listOperations();
    const target = operations.find((operation) => {
      if (operation.operatorId !== this.operatorId) return false;
      if (operation.status !== 'pending') return false;
      if (operation.type === 'record_score') {
        return operation.id === movementId;
      }
      if (operation.type === 'record_bulk_score') {
        return operation.payload.targetGroupIds.some(
          (groupId) =>
            `${operation.id}:${groupId}` === movementId ||
            operation.id === movementId
        );
      }
      if (operation.type === 'undo_movement') {
        return operation.payload.movementId === movementId;
      }
      return false;
    });
    if (!target) return null;
    await this.repository.deleteOperation(target.id);
    await this.refreshState();
    return target;
  }

  async resolveConflict(
    operationId: string,
    action: 'retry' | 'discard'
  ): Promise<boolean> {
    const operation = await this.repository.getOperation(operationId);
    if (!operation || operation.status !== 'conflict') return false;

    if (action === 'discard') {
      await this.repository.deleteOperation(operationId);
      await this.refreshState();
      return true;
    }

    const nowIso = this.now().toISOString();
    await this.repository.updateOperation(operationId, {
      status: 'pending',
      attempts: 0,
      nextAttemptAt: nowIso,
      lastError: null,
      conflict: null,
      updatedAt: nowIso,
    });
    await this.refreshState();
    return true;
  }

  private async scheduleNextRetry(): Promise<void> {
    if (this.retryTimer !== null) {
      this.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }
    if (!this.online || !this.operatorId) return;

    const operations = await this.repository.listOperations();
    const nowMs = this.now().getTime();
    const pending = operations.filter(
      (operation) =>
        operation.operatorId === this.operatorId &&
        operation.status === 'pending'
    );
    const syncing = operations.filter(
      (operation) =>
        operation.operatorId === this.operatorId &&
        operation.status === 'syncing'
    );
    if (pending.length === 0 && syncing.length === 0) return;

    const dueTimes = [
      ...pending.map((operation) =>
        operation.nextAttemptAt
          ? new Date(operation.nextAttemptAt).getTime()
          : nowMs
      ),
      ...syncing.map(
        (operation) =>
          new Date(operation.updatedAt).getTime() + SYNC_SYNCING_LEASE_MS
      ),
    ];
    const earliest = Math.min(...dueTimes);
    const delay = Math.max(0, earliest - nowMs);
    this.retryTimer = this.scheduleTimer(() => {
      this.retryTimer = null;
      if (this.online && this.operatorId) {
        void this.syncNow().catch(() => {});
      }
    }, delay);
  }

  private async markConflict(
    operation: OutboxOperation,
    conflict: SyncConflict
  ): Promise<void> {
    const nowIso = this.now().toISOString();
    await this.repository.updateOperation(operation.id, {
      status: 'conflict',
      conflict,
      lastError: conflict.message,
      nextAttemptAt: null,
      updatedAt: nowIso,
    });
  }

  private async markSynced(
    operation: OutboxOperation,
    resultMovements: ScoreMovementRow[],
    nowIso: string
  ): Promise<void> {
    await this.repository.updateOperation(operation.id, {
      status: 'synced',
      syncedAt: nowIso,
      resultMovements,
      lastError: null,
      conflict: null,
      nextAttemptAt: null,
      updatedAt: nowIso,
    });
  }

  private async handleTransientFailure(
    operation: OutboxOperation,
    failure: { code: string | null; message: string }
  ): Promise<void> {
    const now = this.now();
    const attempts = operation.attempts + 1;
    const delay = computeRetryDelayMs(attempts);
    await this.repository.updateOperation(operation.id, {
      status: 'pending',
      attempts,
      nextAttemptAt: new Date(now.getTime() + delay).toISOString(),
      lastError: failure.message,
      conflict: null,
      updatedAt: now.toISOString(),
    });
  }

  private findAlreadyAppliedMovements(
    operation: OutboxOperation,
    snapshot: OfflineSnapshot
  ): ScoreMovementRow[] | null {
    if (operation.type === 'record_score') {
      const found = snapshot.movements.find(
        (movement) =>
          movement.client_operation_id === operation.id ||
          (movement.id === operation.id &&
            movement.group_id === operation.payload.groupId)
      );
      if (!found) return null;
      if (
        found.points !== operation.payload.points ||
        found.operation_type !== operation.payload.operationType ||
        found.group_id !== operation.payload.groupId
      ) {
        return null;
      }
      return [found];
    }
    if (operation.type === 'record_bulk_score') {
      const found = snapshot.movements.filter(
        (movement) =>
          movement.client_operation_id === operation.id &&
          movement.operation_type === 'bulk'
      );
      if (found.length === 0) return null;
      return found;
    }
    if (operation.type === 'undo_movement') {
      const movement = snapshot.movements.find(
        (item) => item.id === operation.payload.movementId
      );
      if (
        movement &&
        movement.undone &&
        movement.undo_client_operation_id === operation.id
      ) {
        return [movement];
      }
    }
    return null;
  }

  private validateBeforeSend(
    operation: OutboxOperation,
    snapshot: OfflineSnapshot,
    nowIso: string
  ): SyncConflict | null {
    const competition = snapshot.competition;
    if (!competition) {
      return conflictFromFailure({
        kind: 'competition_missing',
        code: null,
        message: 'No hay una competencia activa en el servidor.',
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }
    if (competition.status !== 'active') {
      return conflictFromFailure({
        kind: 'competition_inactive',
        code: null,
        message: `La competencia "${competition.name}" ya no está activa (${competition.status}).`,
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }
    if (competition.score_epoch !== operation.baseEpoch) {
      return conflictFromFailure({
        kind: 'stale_epoch',
        code: null,
        message:
          'La ronda cambió en el servidor desde que se registró la operación offline. Requiere revisión del operador.',
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }

    const groupsById = new Map(
      snapshot.groups.map((group) => [group.id, group])
    );

    if (operation.type === 'record_score') {
      const group = groupsById.get(operation.payload.groupId);
      if (!group) {
        return conflictFromFailure({
          kind: 'group_missing',
          code: null,
          message: 'El grupo ya no existe en el servidor.',
          nowIso,
          serverFetchedAt: snapshot.fetchedAt,
        });
      }
      if (!group.is_active) {
        return conflictFromFailure({
          kind: 'group_inactive',
          code: null,
          message: `El grupo "${group.name}" está inactivo en el servidor.`,
          nowIso,
          serverFetchedAt: snapshot.fetchedAt,
        });
      }
      return null;
    }

    if (operation.type === 'record_bulk_score') {
      const serverActiveIds = snapshot.groups
        .filter((group) => group.is_active)
        .map((group) => group.id)
        .sort();
      const expectedIds = [...operation.payload.targetGroupIds].sort();
      const same =
        serverActiveIds.length === expectedIds.length &&
        serverActiveIds.every((id, index) => id === expectedIds[index]);
      if (!same) {
        return conflictFromFailure({
          kind: 'active_groups_changed',
          code: null,
          message:
            'Los grupos activos cambiaron en el servidor desde que se encoló la acción global. No se aplicó para no modificar grupos no previstos.',
          nowIso,
          serverFetchedAt: snapshot.fetchedAt,
        });
      }
      return null;
    }

    const movement = snapshot.movements.find(
      (item) => item.id === operation.payload.movementId
    );
    if (!movement) {
      return conflictFromFailure({
        kind: 'movement_missing',
        code: null,
        message: 'El movimiento que se intentaba deshacer ya no existe en el servidor.',
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }
    if (movement.undone) {
      return conflictFromFailure({
        kind: 'movement_already_undone',
        code: null,
        message: 'El movimiento ya fue revertido por otro operador en el servidor.',
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }
    if (movement.score_epoch !== operation.baseEpoch) {
      return conflictFromFailure({
        kind: 'movement_epoch_changed',
        code: null,
        message:
          'El movimiento pertenece a una ronda distinta de la ronda actual; no se revirtió.',
        nowIso,
        serverFetchedAt: snapshot.fetchedAt,
      });
    }
    return null;
  }

  private conflictFromServerError(
    error: unknown,
    operation: OutboxOperation,
    snapshot: OfflineSnapshot | null,
    nowIso: string
  ): SyncConflict {
    const failure = classifySyncFailure(error);
    const message = failure.message;
    let kind: SyncConflict['kind'] = 'rejected_by_server';
    const normalized = message.toLowerCase();
    if (normalized.includes('grupo') && normalized.includes('inactivo')) {
      kind = 'group_inactive';
    } else if (normalized.includes('grupo') && normalized.includes('no existe')) {
      kind = 'group_missing';
    } else if (
      normalized.includes('movimiento') &&
      normalized.includes('revertido')
    ) {
      kind = 'movement_already_undone';
    } else if (
      normalized.includes('competencia') &&
      normalized.includes('no está activa')
    ) {
      kind = 'competition_inactive';
    }
    return conflictFromFailure({
      kind,
      code: failure.code,
      message: `El servidor rechazó la operación de "${operation.type}": ${message}`,
      nowIso,
      serverFetchedAt: snapshot?.fetchedAt ?? null,
    });
  }

  private async applySnapshot(
    snapshot: OfflineSnapshot,
    resultMovements: ScoreMovementRow[],
    nowIso: string
  ): Promise<OfflineSnapshot> {
    const updated = mergeServerMovementsIntoSnapshot(
      snapshot,
      resultMovements,
      nowIso
    );
    await this.repository.saveSnapshot(updated);
    return updated;
  }

  async syncNow(): Promise<SyncRunResult> {
    if (!this.online) {
      await this.refreshState();
      return {
        processed: 0,
        synced: 0,
        conflicts: 0,
        pending: this.state.pendingCount,
        skippedReason: 'offline',
      };
    }
    if (!this.operatorId) {
      await this.refreshState();
      return {
        processed: 0,
        synced: 0,
        conflicts: 0,
        pending: this.state.pendingCount,
        skippedReason: 'no_operator',
      };
    }
    if (this.runLock) {
      return {
        processed: 0,
        synced: 0,
        conflicts: 0,
        pending: this.state.pendingCount,
        skippedReason: 'already_running',
      };
    }

    const run = this.performSync();
    this.runLock = run;
    try {
      return await run;
    } finally {
      this.runLock = null;
      await this.refreshState();
      await this.scheduleNextRetry();
    }
  }

  private async performSync(): Promise<SyncRunResult> {
    const now = this.now();
    await this.repository.recoverStaleSyncing(now);
    await this.refreshState();

    const allOperations = await this.repository.listOperations();
    const dueOperations = allOperations
      .filter(
        (operation) =>
          operation.operatorId === this.operatorId &&
          operation.status === 'pending' &&
          (!operation.nextAttemptAt ||
            new Date(operation.nextAttemptAt).getTime() <= now.getTime())
      )
      .sort((a, b) => {
        const byDate = a.createdAt.localeCompare(b.createdAt);
        return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
      });

    const snapshots = new Map<string, OfflineSnapshot>();
    let processed = 0;
    let synced = 0;
    let conflicts = 0;
    this.lastRunAt = now.toISOString();

    for (const operation of dueOperations) {
      if (!this.online || !this.operatorId) break;
      if (operation.operatorId !== this.operatorId) continue;

      const stepNow = this.now();
      const stepNowIso = stepNow.toISOString();

      const current = await this.repository.getOperation(operation.id);
      if (!current || current.status !== 'pending') continue;

      await this.repository.updateOperation(operation.id, {
        status: 'syncing',
        updatedAt: stepNowIso,
      });

      let snapshot = snapshots.get(operation.competitionId);
      if (!snapshot) {
        try {
          const fetched = await this.adapter.fetchSnapshot(
            operation.competitionId
          );
          if (!fetched) {
            await this.markConflict(
              current,
              conflictFromFailure({
                kind: 'competition_missing',
                code: null,
                message:
                  'La competencia de la operación ya no existe o no está disponible en el servidor.',
                nowIso: stepNowIso,
                serverFetchedAt: null,
              })
            );
            conflicts += 1;
            processed += 1;
            await this.refreshState();
            continue;
          }
          snapshot = fetched;
          snapshots.set(operation.competitionId, snapshot);
          await this.repository.saveSnapshot(snapshot);
        } catch (error) {
          const failure = classifySyncFailure(error);
          if (failure.retryable) {
            await this.handleTransientFailure(current, failure);
            await this.refreshState();
            break;
          }
          await this.markConflict(
            current,
            this.conflictFromServerError(error, current, null, stepNowIso)
          );
          conflicts += 1;
          processed += 1;
          await this.refreshState();
          continue;
        }
      }

      // Reconciliación: si el servidor ya aplicó la operación (ACK perdido),
      // se marca sincronizada sin volver a escribir ni duplicar.
      const alreadyApplied = this.findAlreadyAppliedMovements(
        current,
        snapshot
      );
      if (alreadyApplied && alreadyApplied.length > 0) {
        await this.markSynced(current, alreadyApplied, stepNowIso);
        synced += 1;
        processed += 1;
        await this.refreshState();
        continue;
      }

      const conflict = this.validateBeforeSend(current, snapshot, stepNowIso);
      if (conflict) {
        await this.markConflict(current, conflict);
        conflicts += 1;
        processed += 1;
        await this.refreshState();
        continue;
      }

      try {
        let resultMovements: ScoreMovementRow[];
        if (current.type === 'record_score') {
          const movement = await this.adapter.recordScore({
            operationId: current.id,
            groupId: current.payload.groupId,
            points: current.payload.points,
            operationType: current.payload.operationType,
            reason: current.payload.reason,
          });
          resultMovements = [movement];
        } else if (current.type === 'record_bulk_score') {
          resultMovements = await this.adapter.recordBulkScore({
            operationId: current.id,
            competitionId: current.competitionId,
            points: current.payload.points,
            reason: current.payload.reason,
          });
          if (resultMovements.length === 0) {
            throw {
              message:
                'El servidor no devolvió movimientos para la acción global.',
              retryable: false,
              code: null,
            };
          }
        } else {
          const movement = await this.adapter.undoMovement({
            operationId: current.id,
            movementId: current.payload.movementId,
          });
          resultMovements = [movement];
        }

        snapshot = await this.applySnapshot(
          snapshot,
          resultMovements,
          this.now().toISOString()
        );
        snapshots.set(current.competitionId, snapshot);
        await this.markSynced(
          current,
          resultMovements,
          this.now().toISOString()
        );
        synced += 1;
        processed += 1;
        await this.refreshState();
      } catch (error) {
        const failure = classifySyncFailure(error);
        if (failure.retryable) {
          await this.handleTransientFailure(current, failure);
          await this.refreshState();
          break;
        }
        await this.markConflict(
          current,
          this.conflictFromServerError(
            error,
            current,
            snapshot,
            this.now().toISOString()
          )
        );
        conflicts += 1;
        processed += 1;
        await this.refreshState();
      }
    }

    await this.refreshState();
    const pending = this.state.queuedCount;
    return { processed, synced, conflicts, pending };
  }
}

export function createDefaultGroupTargetIds(groups: GroupRow[]): string[] {
  return groups.filter((group) => group.is_active).map((group) => group.id);
}
