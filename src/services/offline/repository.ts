import Dexie from 'dexie';
import type { OfflineSnapshot, OutboxOperation } from './types';
import { SYNC_SYNCING_LEASE_MS } from './retry';
import type { ScoreboardOfflineDatabase } from './db';

export interface OutboxOperationPatch {
  status?: OutboxOperation['status'];
  attempts?: number;
  nextAttemptAt?: string | null;
  lastError?: string | null;
  conflict?: OutboxOperation['conflict'];
  syncedAt?: string | null;
  resultMovements?: OutboxOperation['resultMovements'];
  updatedAt?: string;
}

export class OfflineRepository {
  constructor(private readonly db: ScoreboardOfflineDatabase) {}

  async close(): Promise<void> {
    await this.db.close();
  }

  async getSnapshot(competitionId: string): Promise<OfflineSnapshot | null> {
    return (await this.db.snapshots.get(competitionId)) ?? null;
  }

  async getLatestSnapshot(): Promise<OfflineSnapshot | null> {
    const snapshots = await this.db.snapshots
      .orderBy('fetchedAt')
      .reverse()
      .limit(1)
      .toArray();
    return snapshots[0] ?? null;
  }

  async saveSnapshot(snapshot: OfflineSnapshot): Promise<void> {
    await this.db.snapshots.put(snapshot);
  }

  async listOperations(competitionId?: string): Promise<OutboxOperation[]> {
    const operations = competitionId
      ? await this.db.outbox
          .where('competitionId')
          .equals(competitionId)
          .toArray()
      : await this.db.outbox.toArray();
    return operations.sort((a, b) => {
      const byDate = a.createdAt.localeCompare(b.createdAt);
      if (byDate !== 0) return byDate;
      return a.id.localeCompare(b.id);
    });
  }

  async getOperation(id: string): Promise<OutboxOperation | null> {
    return (await this.db.outbox.get(id)) ?? null;
  }

  /**
   * Inserta una operación en la cola. El id es la clave de idempotencia:
   * si ya existe, no se duplica y se devuelve la existente.
   */
  async enqueueOperation(
    operation: OutboxOperation
  ): Promise<{ operation: OutboxOperation; created: boolean }> {
    return this.db.transaction('rw', this.db.outbox, async () => {
      const existing = await this.db.outbox.get(operation.id);
      if (existing) {
        return { operation: existing, created: false };
      }
      await this.db.outbox.add(operation);
      return { operation, created: true };
    });
  }

  async updateOperation(
    id: string,
    patch: OutboxOperationPatch
  ): Promise<OutboxOperation | null> {
    return this.db.transaction('rw', this.db.outbox, async () => {
      const existing = await this.db.outbox.get(id);
      if (!existing) return null;
      const updated = {
        ...existing,
        ...patch,
      } as OutboxOperation;
      await this.db.outbox.put(updated);
      return updated;
    });
  }

  async deleteOperation(id: string): Promise<void> {
    await this.db.outbox.delete(id);
  }

  /**
   * Recupera operaciones que quedaron en `syncing` tras un cierre/caída y
   * cuyo lease expiró. Se devuelven a `pending` sin marcarlas como exitosas.
   */
  async recoverStaleSyncing(
    now: Date,
    leaseMs: number = SYNC_SYNCING_LEASE_MS
  ): Promise<number> {
    const threshold = now.getTime() - leaseMs;
    const syncing = await this.db.outbox
      .where('status')
      .equals('syncing')
      .toArray();
    const stale = syncing.filter(
      (operation) => new Date(operation.updatedAt).getTime() <= threshold
    );
    if (stale.length === 0) return 0;

    await this.db.transaction('rw', this.db.outbox, async () => {
      for (const operation of stale) {
        await this.db.outbox.put({
          ...operation,
          status: 'pending',
          lastError:
            'La sincronización se interrumpió antes de confirmar; se reintentará sin duplicar.',
          updatedAt: now.toISOString(),
          nextAttemptAt: now.toISOString(),
        } as OutboxOperation);
      }
    });
    return stale.length;
  }

  async pruneSyncedOperations(olderThanIso: string): Promise<number> {
    return this.db.transaction('rw', this.db.outbox, async () => {
      const synced = await this.db.outbox
        .where('status')
        .equals('synced')
        .toArray();
      const expired = synced.filter(
        (operation) =>
          operation.syncedAt !== null && operation.syncedAt < olderThanIso
      );
      for (const operation of expired) {
        await this.db.outbox.delete(operation.id);
      }
      return expired.length;
    });
  }

  async clearOperations(): Promise<void> {
    await this.db.outbox.clear();
  }

  static isUniqueConstraintError(error: unknown): boolean {
    return error instanceof Dexie.ConstraintError;
  }
}
