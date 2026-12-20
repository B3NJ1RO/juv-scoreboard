import Dexie, { type Table } from 'dexie';
import type { OfflineSnapshot, OutboxOperation } from './types';

export const OFFLINE_DB_NAME = 'juv-scoreboard-offline';

export class ScoreboardOfflineDatabase extends Dexie {
  snapshots!: Table<OfflineSnapshot, string>;
  outbox!: Table<OutboxOperation, string>;

  constructor(name: string = OFFLINE_DB_NAME) {
    super(name);
    this.version(1).stores({
      snapshots: 'competitionId, fetchedAt',
      outbox:
        'id, competitionId, operatorId, status, createdAt, nextAttemptAt',
    });
  }
}

let defaultDatabase: ScoreboardOfflineDatabase | null = null;

export function getDefaultOfflineDatabase(): ScoreboardOfflineDatabase {
  if (!defaultDatabase) {
    defaultDatabase = new ScoreboardOfflineDatabase();
  }
  return defaultDatabase;
}

export function createOfflineDatabase(
  name: string
): ScoreboardOfflineDatabase {
  return new ScoreboardOfflineDatabase(name);
}
