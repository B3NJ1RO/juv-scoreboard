import type {
  CompetitionRow,
  GroupRow,
  ProfileRow,
  ScoreMovementRow,
} from '@/types/database';
import type {
  OfflineSnapshot,
  OutboxOperation,
  SyncAdapter,
} from '@/services/offline';

export function makeCompetition(overrides: Partial<CompetitionRow> = {}): CompetitionRow {
  return {
    id: 'comp-1',
    name: 'Festival Juvenil',
    description: null,
    status: 'active',
    min_groups: 2,
    max_groups: 8,
    score_epoch: 3,
    created_by: 'admin-1',
    created_at: '2026-12-01T18:00:00Z',
    updated_at: '2026-12-20T18:00:00Z',
    ...overrides,
  };
}

export function makeGroup(
  id: string,
  overrides: Partial<GroupRow> = {}
): GroupRow {
  return {
    id,
    competition_id: 'comp-1',
    name: `Grupo ${id}`,
    color: '#c1a87d',
    is_active: true,
    display_order: 1,
    score: 0,
    created_at: '2026-12-01T18:00:00Z',
    updated_at: '2026-12-20T18:00:00Z',
    ...overrides,
  };
}

export function makeProfile(id: string, overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    id,
    email: `${id}@example.test`,
    full_name: `Operador ${id}`,
    role: 'Admin',
    is_active: true,
    created_at: '2026-12-01T18:00:00Z',
    updated_at: '2026-12-20T18:00:00Z',
    ...overrides,
  };
}

export function makeSnapshot(
  overrides: Partial<OfflineSnapshot> = {}
): OfflineSnapshot {
  const competition = overrides.competition ?? makeCompetition();
  return {
    competitionId: competition.id,
    competition,
    groups: overrides.groups ?? [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
    movements: overrides.movements ?? [],
    profiles: overrides.profiles ?? [makeProfile('admin-1')],
    fetchedAt: overrides.fetchedAt ?? '2026-12-20T19:00:00Z',
  };
}

export function makeScoreMovement(overrides: Partial<ScoreMovementRow> = {}): ScoreMovementRow {
  return {
    id: 'mov-1',
    competition_id: 'comp-1',
    group_id: 'group-a',
    points: 5,
    operation_type: 'quick',
    reason: null,
    created_by: 'admin-1',
    undone: false,
    undone_at: null,
    undone_by: null,
    related_movement_id: null,
    score_epoch: 3,
    client_operation_id: null,
    undo_client_operation_id: null,
    created_at: '2026-12-20T19:00:00Z',
    ...overrides,
  };
}

export function makeOutboxOperation(
  overrides: Partial<OutboxOperation> & {
    type?: OutboxOperation['type'];
  } = {}
): OutboxOperation {
  const base = {
    id: 'op-1',
    competitionId: 'comp-1',
    operatorId: 'admin-1',
    baseEpoch: 3,
    status: 'pending' as const,
    createdAt: '2026-12-20T19:10:00Z',
    updatedAt: '2026-12-20T19:10:00Z',
    attempts: 0,
    nextAttemptAt: '2026-12-20T19:10:00Z',
    lastError: null,
    conflict: null,
    syncedAt: null,
    resultMovements: null,
  };
  const type = overrides.type ?? 'record_score';
  const payload =
    overrides.payload ??
    (type === 'record_score'
      ? { groupId: 'group-a', points: 25, operationType: 'quick' as const, reason: null }
      : type === 'record_bulk_score'
        ? { points: 10, reason: null, targetGroupIds: ['group-a', 'group-b'] }
        : { movementId: 'mov-1' });

  return {
    ...base,
    ...overrides,
    type,
    payload,
  } as OutboxOperation;
}

export interface FakeServerControls {
  adapter: SyncAdapter;
  serverSnapshot: () => OfflineSnapshot;
  updateSnapshot: (
    mutator: (snapshot: OfflineSnapshot) => OfflineSnapshot
  ) => void;
  calls: {
    fetchSnapshot: string[];
    recordScore: Array<{ operationId: string; groupId: string; points: number }>;
    recordBulkScore: Array<{ operationId: string; competitionId: string; points: number }>;
    undoMovement: Array<{ operationId: string; movementId: string }>;
  };
  failNextFetchSnapshot: () => void;
  failNextRecordScoreAfterApply: () => void;
  failNextRecordScore: () => void;
}

/**
 * Servidor en memoria simple para el motor de sincronización. Devuelve
 * copias del snapshot para que el motor no pueda mutar el estado persistente.
 */
export function createFakeAdapter(
  initialSnapshot: OfflineSnapshot
): FakeServerControls {
  let snapshot = structuredClone(initialSnapshot);
  const calls = {
    fetchSnapshot: [] as string[],
    recordScore: [] as Array<{ operationId: string; groupId: string; points: number }>,
    recordBulkScore: [] as Array<{
      operationId: string;
      competitionId: string;
      points: number;
    }>,
    undoMovement: [] as Array<{ operationId: string; movementId: string }>,
  };
  let failNextFetch = false;
  let failNextRecord = false;
  let failNextRecordAfterApply = false;

  const errorNetwork = (): never => {
    throw new Error('Failed to fetch');
  };

  const adapter: SyncAdapter = {
    async fetchSnapshot(competitionId) {
      calls.fetchSnapshot.push(competitionId);
      if (failNextFetch) {
        failNextFetch = false;
        return errorNetwork();
      }
      return structuredClone(snapshot);
    },
    async recordScore(input) {
      calls.recordScore.push({
        operationId: input.operationId,
        groupId: input.groupId,
        points: input.points,
      });
      if (failNextRecord) {
        failNextRecord = false;
        return errorNetwork();
      }
      const movement: ScoreMovementRow = {
        id: input.operationId,
        competition_id: snapshot.competition.id,
        group_id: input.groupId,
        points: input.points,
        operation_type: input.operationType,
        reason: input.reason,
        created_by: snapshot.competition.created_by ?? 'admin-1',
        undone: false,
        undone_at: null,
        undone_by: null,
        related_movement_id: null,
        score_epoch: snapshot.competition.score_epoch,
        client_operation_id: input.operationId,
        undo_client_operation_id: null,
        created_at: new Date().toISOString(),
      };
      snapshot.groups = snapshot.groups.map((group) =>
        group.id === input.groupId
          ? { ...group, score: group.score + input.points, updated_at: movement.created_at }
          : group
      );
      snapshot.movements = [...snapshot.movements, movement];
      if (failNextRecordAfterApply) {
        failNextRecordAfterApply = false;
        return errorNetwork();
      }
      return structuredClone(movement);
    },
    async recordBulkScore(input) {
      calls.recordBulkScore.push({
        operationId: input.operationId,
        competitionId: input.competitionId,
        points: input.points,
      });
      if (failNextRecord) {
        failNextRecord = false;
        return errorNetwork();
      }
      const createdAt = new Date().toISOString();
      const movements: ScoreMovementRow[] = snapshot.groups
        .filter((group) => group.is_active)
        .map((group) => ({
          id: `${input.operationId}:${group.id}`,
          competition_id: snapshot.competition.id,
          group_id: group.id,
          points: input.points,
          operation_type: 'bulk' as const,
          reason: input.reason,
          created_by: snapshot.competition.created_by ?? 'admin-1',
          undone: false,
          undone_at: null,
          undone_by: null,
          related_movement_id: null,
          score_epoch: snapshot.competition.score_epoch,
          client_operation_id: input.operationId,
          undo_client_operation_id: null,
          created_at: createdAt,
        }));
      snapshot.groups = snapshot.groups.map((group) =>
        group.is_active
          ? { ...group, score: group.score + input.points, updated_at: createdAt }
          : group
      );
      snapshot.movements = [...snapshot.movements, ...movements];
      if (failNextRecordAfterApply) {
        failNextRecordAfterApply = false;
        return errorNetwork();
      }
      return structuredClone(movements);
    },
    async undoMovement(input) {
      calls.undoMovement.push({
        operationId: input.operationId,
        movementId: input.movementId,
      });
      if (failNextRecord) {
        failNextRecord = false;
        return errorNetwork();
      }
      const existing = snapshot.movements.find(
        (movement) => movement.id === input.movementId
      );
      if (!existing) return errorNetwork();
      const now = new Date().toISOString();
      const movement: ScoreMovementRow = {
        ...existing,
        undone: true,
        undone_at: now,
        undone_by: snapshot.competition.created_by ?? 'admin-1',
        undo_client_operation_id: input.operationId,
      };
      snapshot.movements = snapshot.movements.map((item) =>
        item.id === movement.id ? movement : item
      );
      snapshot.groups = snapshot.groups.map((group) =>
        group.id === movement.group_id
          ? {
              ...group,
              score: group.score - movement.points,
              updated_at: now,
            }
          : group
      );
      if (failNextRecordAfterApply) {
        failNextRecordAfterApply = false;
        return errorNetwork();
      }
      return structuredClone(movement);
    },
  };

  return {
    adapter,
    serverSnapshot: () => structuredClone(snapshot),
    updateSnapshot: (mutator: (snapshot: OfflineSnapshot) => OfflineSnapshot) => {
      snapshot = structuredClone(mutator(structuredClone(snapshot)));
    },
    calls,
    failNextFetchSnapshot: () => {
      failNextFetch = true;
    },
    failNextRecordScoreAfterApply: () => {
      failNextRecordAfterApply = true;
    },
    failNextRecordScore: () => {
      failNextRecord = true;
    },
  };
}
