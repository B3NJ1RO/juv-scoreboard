import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OfflineRepository } from '@/services/offline/repository';
import { OfflineSyncEngine } from '@/services/offline/syncEngine';
import { createOfflineDatabase } from '@/services/offline/db';
import {
  createFakeAdapter,
  makeGroup,
  makeScoreMovement,
  makeSnapshot,
  type FakeServerControls,
} from './offlineTestUtils';

const INITIAL_NOW = Date.parse('2026-12-20T20:00:00.000Z');

interface Harness {
  db: ReturnType<typeof createOfflineDatabase>;
  repository: OfflineRepository;
  engine: OfflineSyncEngine;
  clock: { value: number };
  timers: Map<number, { callback: () => void; delay: number; cancelled: boolean }>;
  adapter: FakeServerControls['adapter'];
  controls: FakeServerControls;
}

let harness: Harness | null = null;

function createHarness(adapter: FakeServerControls['adapter']): Harness {
  const clock = { value: INITIAL_NOW };
  const timers = new Map<number, { callback: () => void; delay: number; cancelled: boolean }>();
  let timerId = 0;
  const database = createOfflineDatabase(`juv-test-offline-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const repository = new OfflineRepository(database);
  const engine = new OfflineSyncEngine({
    repository,
    adapter,
    now: () => new Date(clock.value),
    scheduleTimer: (callback, delay) => {
      const id = ++timerId;
      timers.set(id, { callback, delay, cancelled: false });
      return id;
    },
    clearTimer: (handle) => {
      const id = handle as number;
      const timer = timers.get(id);
      if (timer) timer.cancelled = true;
    },
  });
  return {
    db: database,
    repository,
    engine,
    clock,
    timers,
    adapter,
    controls: {
      adapter,
      serverSnapshot: () => {
        throw new Error('No disponible en este harness');
      },
      updateSnapshot: () => {
        throw new Error('No disponible en este harness');
      },
      calls: {
        fetchSnapshot: [],
        recordScore: [],
        recordBulkScore: [],
        undoMovement: [],
      },
      failNextFetchSnapshot: () => {},
      failNextRecordScore: () => {},
      failNextRecordScoreAfterApply: () => {},
    },
  } as Harness;
}

function advanceTime(ms: number): void {
  if (!harness) throw new Error('Harness no inicializado');
  harness.clock.value += ms;
}

function latestTimer(): { callback: () => void; delay: number } | null {
  if (!harness) return null;
  const values = [...harness.timers.values()].filter((timer) => !timer.cancelled);
  if (values.length === 0) return null;
  const latest = values.at(-1);
  if (!latest) return null;
  return { callback: latest.callback, delay: latest.delay };
}

async function flush(): Promise<void> {
  // El motor usa promesas concretas; no hay timers reales en esta prueba.
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  // Los harnesses se crean por test para aislar bases IndexedDB.
});

afterEach(async () => {
  if (!harness) return;
  try {
    await harness.engine.getState();
    await harness.repository.close();
    await harness.db.delete();
  } catch {
    // La base puede haber fallado antes; no es relevante limpiar.
  }
  harness = null;
});

describe('OfflineSyncEngine - cola, sincronización y consistencia', () => {
  it('no sincroniza mientras está offline y recupera al volver sin duplicar la misma operación', async () => {
    const controls = createFakeAdapter(
      makeSnapshot({
        groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
      })
    );
    const initialSnapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
    });
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    // La app carga la última instantánea sincronizada al iniciar.
    await current.repository.saveSnapshot(initialSnapshot);

    await engine.setNetworkOnline(false);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-1',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'Manual offline',
    });

    const offlineResult = await engine.syncNow();
    expect(offlineResult.skippedReason).toBe('offline');
    expect(engine.getState().pendingCount).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(0);
    expect(current.repository).toBeDefined();

    // La proyección muestra la operación antes de que el servidor la confirme.
    const projection = engine.getProjection(initialSnapshot);
    expect(projection.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(projection.pendingMovementIds.has('op-1')).toBe(true);

    await engine.setNetworkOnline(true);
    const onlineResult = await engine.syncNow();
    expect(onlineResult.synced).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(1);
    expect(controls.calls.recordScore.at(0)?.operationId).toBe('op-1');

    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getState().syncedCount).toBe(1);
    expect(engine.getState().conflictCount).toBe(0);

    const saved = await current.repository.getSnapshot('comp-1');
    expect(saved?.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(saved?.movements.find((movement) => movement.id === 'op-1')?.client_operation_id).toBe(
      'op-1'
    );

    // El mismo id de operación no crea una segunda fila ni una segunda llamada.
    await engine.queueRecordScore({
      operationId: 'op-1',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'Manual offline',
    });
    const operations = await current.repository.listOperations();
    expect(operations).toHaveLength(1);
    expect(operations.at(0)?.status).toBe('synced');
    expect(controls.calls.recordScore).toHaveLength(1);
  });

  it('reintenta con backoff y no marca la operación como sincronizada mientras falla', async () => {
    const controls = createFakeAdapter(
      makeSnapshot({
        groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
      })
    );
    controls.failNextRecordScore();
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-retry',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'custom',
      reason: 'Reintento',
    });

    const first = await engine.syncNow();
    expect(first.pending).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(1);

    const failed = await current.repository.getOperation('op-retry');
    expect(failed?.status).toBe('pending');
    expect(failed?.attempts).toBe(1);
    expect(failed?.lastError).toContain('Failed to fetch');
    const nextAttempt = new Date(failed?.nextAttemptAt ?? '').getTime();
    expect(nextAttempt - INITIAL_NOW).toBe(1000);
    expect(latestTimer()?.delay ?? 0).toBe(1000);

    // Antes del próximo intento no se reintenta ni se cuenta como sincronizada.
    advanceTime(999);
    const almostDue = await engine.syncNow();
    expect(almostDue.processed).toBe(0);
    expect(engine.getState().syncedCount).toBe(0);
    expect(controls.calls.recordScore).toHaveLength(1);

    advanceTime(1);
    const second = await engine.syncNow();
    expect(second.synced).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(2);
    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getState().syncedCount).toBe(1);
    const saved = await current.repository.getSnapshot('comp-1');
    expect(saved?.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(saved?.movements.find((movement) => movement.id === 'op-retry')).toBeTruthy();
    await flush();
  });

  it('si la respuesta se pierde después de aplicar en servidor, reintenta sin duplicar', async () => {
    const controls = createFakeAdapter(
      makeSnapshot({
        groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
      })
    );
    controls.failNextRecordScoreAfterApply();
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-lost-ack',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'ACK perdido',
    });

    const first = await engine.syncNow();
    expect(first.pending).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(1);
    // El servidor ya aplicó el movimiento (grupo en 35 y movimiento existe),
    // pero el cliente no recibió el ACK.
    const serverSnapshot = controls.serverSnapshot();
    expect(serverSnapshot.groups.find((group) => group.id === 'group-a')?.score).toBe(35);

    advanceTime(1000);
    const second = await engine.syncNow();
    expect(second.synced).toBe(1);
    // No se repite la escritura: el motor reconcilia por client_operation_id.
    expect(controls.calls.recordScore).toHaveLength(1);
    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getState().syncedCount).toBe(1);
    const saved = await current.repository.getSnapshot('comp-1');
    expect(saved?.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(saved?.movements.some((movement) => movement.id === 'op-lost-ack')).toBe(true);
  });

  it('detecta conflicto por ronda anterior y exige resolución humana', async () => {
    const snapshot = makeSnapshot({
      competition: {
        id: 'comp-1',
        name: 'Festival Juvenil',
        description: null,
        status: 'active',
        min_groups: 2,
        max_groups: 8,
        score_epoch: 4,
        created_by: 'admin-1',
        created_at: '2026-12-01T18:00:00Z',
        updated_at: '2026-12-20T18:00:00Z',
      },
      groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
    });
    const controls = createFakeAdapter(snapshot);
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-stale',
      competitionId: 'comp-1',
      baseEpoch: 3, // El servidor ya está en la ronda 4.
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'Offline',
    });

    const first = await engine.syncNow();
    expect(first.conflicts).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(0);

    const operation = await current.repository.getOperation('op-stale');
    expect(operation?.status).toBe('conflict');
    expect(operation?.conflict?.kind).toBe('stale_epoch');

    // La proyección no aplica el conflicto.
    const projected = engine.getProjection(
      await current.repository.getSnapshot('comp-1')
    );
    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(10);
    expect(projected.pendingMovementIds.size).toBe(0);

    // Reintentar sin que el servidor cambie de ronda sigue siendo conflicto.
    await engine.resolveConflict('op-stale', 'retry');
    const retry = await engine.syncNow();
    expect(retry.conflicts).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(0);

    const stillConflict = await current.repository.getOperation('op-stale');
    expect(stillConflict?.status).toBe('conflict');

    // Descartar libera la cola y no escribe nada.
    await engine.resolveConflict('op-stale', 'discard');
    expect(await current.repository.getOperation('op-stale')).toBeNull();
    expect(engine.getState().conflictCount).toBe(0);
    expect(controls.calls.recordScore).toHaveLength(0);
  });

  it('detecta que el grupo se desactivó y se resuelve al reactivarlo', async () => {
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
    });
    const controls = createFakeAdapter(snapshot);
    controls.updateSnapshot((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === 'group-a' ? { ...group, is_active: false } : group
      ),
    }));
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-inactive',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'Offline',
    });

    const first = await engine.syncNow();
    expect(first.conflicts).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(0);
    expect((await current.repository.getOperation('op-inactive'))?.conflict?.kind).toBe(
      'group_inactive'
    );

    // El operador reactiva el grupo en el servidor; luego el reintento puede pasar.
    controls.updateSnapshot((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === 'group-a' ? { ...group, is_active: true, score: 0 } : group
      ),
    }));
    await engine.resolveConflict('op-inactive', 'retry');
    const second = await engine.syncNow();
    expect(second.synced).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(1);
    const saved = await current.repository.getSnapshot('comp-1');
    expect(saved?.groups.find((group) => group.id === 'group-a')?.score).toBe(25);
  });

  it('bloquea un bulk si cambió el conjunto de grupos activos y lo resuelve tras revertir el cambio', async () => {
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
    });
    const controls = createFakeAdapter(snapshot);
    controls.updateSnapshot((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === 'group-b' ? { ...group, is_active: false } : group
      ),
    }));
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordBulkScore({
      operationId: 'op-bulk-conflict',
      competitionId: 'comp-1',
      baseEpoch: 3,
      points: 10,
      reason: 'Global',
      targetGroupIds: ['group-a', 'group-b'],
    });

    const first = await engine.syncNow();
    expect(first.conflicts).toBe(1);
    expect(controls.calls.recordBulkScore).toHaveLength(0);
    expect((await current.repository.getOperation('op-bulk-conflict'))?.conflict?.kind).toBe(
      'active_groups_changed'
    );

    // Se restaura el estado previsto antes del encolado: el reintento aplica el bulk.
    controls.updateSnapshot((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === 'group-b' ? { ...group, is_active: true } : group
      ),
    }));
    await engine.resolveConflict('op-bulk-conflict', 'retry');
    const second = await engine.syncNow();
    expect(second.synced).toBe(1);
    expect(controls.calls.recordBulkScore).toHaveLength(1);
    const saved = await current.repository.getSnapshot('comp-1');
    expect(saved?.groups.find((group) => group.id === 'group-a')?.score).toBe(20);
    expect(saved?.groups.find((group) => group.id === 'group-b')?.score).toBe(30);

    // Encolar el mismo id de bulk no duplica la operación ni la escritura.
    await engine.queueRecordBulkScore({
      operationId: 'op-bulk-conflict',
      competitionId: 'comp-1',
      baseEpoch: 3,
      points: 10,
      reason: 'Global',
      targetGroupIds: ['group-a', 'group-b'],
    });
    expect(controls.calls.recordBulkScore).toHaveLength(1);
    const operations = await current.repository.listOperations();
    expect(operations).toHaveLength(1);
    expect(operations.at(0)?.status).toBe('synced');
  });

  it('permite cancelar una operación local antes de sincronizar (individual y global)', async () => {
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
      movements: [
        makeScoreMovement({
          id: 'mov-1',
          group_id: 'group-a',
          points: 5,
          score_epoch: 3,
        }),
      ],
    });
    const controls = createFakeAdapter(snapshot);
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(false);
    await engine.setOperatorId('admin-1');

    const score = await engine.queueRecordScore({
      operationId: 'op-cancel-score',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: null,
    });
    expect(score.type).toBe('record_score');

    const projectedBefore = engine.getProjection(snapshot);
    expect(projectedBefore.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(projectedBefore.pendingMovementIds.has('op-cancel-score')).toBe(true);

    const cancelled = await engine.cancelPendingMovement('op-cancel-score');
    expect(cancelled?.id).toBe('op-cancel-score');
    const projectedAfter = engine.getProjection(snapshot);
    expect(projectedAfter.groups.find((group) => group.id === 'group-a')?.score).toBe(10);
    expect(projectedAfter.pendingMovementIds.has('op-cancel-score')).toBe(false);
    expect(engine.getState().pendingCount).toBe(0);

    const bulk = await engine.queueRecordBulkScore({
      operationId: 'op-cancel-bulk',
      competitionId: 'comp-1',
      baseEpoch: 3,
      points: 10,
      reason: null,
      targetGroupIds: ['group-a', 'group-b'],
    });
    const projectedBulk = engine.getProjection(snapshot);
    expect(projectedBulk.groups.find((group) => group.id === 'group-a')?.score).toBe(20);
    expect(projectedBulk.pendingMovementIds.has('op-cancel-bulk:group-a')).toBe(true);
    expect(projectedBulk.pendingMovementIds.has('op-cancel-bulk:group-b')).toBe(true);

    const cancelledBulk = await engine.cancelPendingMovement(
      `${bulk.id}:group-b`
    );
    expect(cancelledBulk?.id).toBe('op-cancel-bulk');
    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getProjection(snapshot).groups.find((group) => group.id === 'group-a')?.score).toBe(
      10
    );

    const undo = await engine.queueUndoMovement({
      operationId: 'op-cancel-undo',
      competitionId: 'comp-1',
      baseEpoch: 3,
      movementId: 'mov-1',
    });
    expect(undo.type).toBe('undo_movement');
    expect(engine.getProjection(snapshot).groups.find((group) => group.id === 'group-a')?.score).toBe(
      5
    );
    await engine.cancelPendingMovement('mov-1');
    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getProjection(snapshot).groups.find((group) => group.id === 'group-a')?.score).toBe(
      10
    );
    expect(controls.calls.recordScore).toHaveLength(0);
    expect(controls.calls.recordBulkScore).toHaveLength(0);
    expect(controls.calls.undoMovement).toHaveLength(0);
  });

  it('recupera operaciones syncings vencidas sin duplicar y las sincroniza', async () => {
    const controls = createFakeAdapter(
      makeSnapshot({
        groups: [makeGroup('group-a', { score: 10 }), makeGroup('group-b', { score: 20 })],
      })
    );
    const current = createHarness(controls.adapter);
    harness = current;
    const engine = current.engine;

    await engine.setNetworkOnline(true);
    await engine.setOperatorId('admin-1');
    await engine.queueRecordScore({
      operationId: 'op-stale-syncing',
      competitionId: 'comp-1',
      baseEpoch: 3,
      groupId: 'group-a',
      points: 25,
      operationType: 'quick',
      reason: 'Lease',
    });

    await current.repository.updateOperation('op-stale-syncing', {
      status: 'syncing',
      attempts: 1,
      updatedAt: new Date(INITIAL_NOW - 120_000).toISOString(),
    });

    const result = await engine.syncNow();
    expect(result.synced).toBe(1);
    expect(controls.calls.recordScore).toHaveLength(1);
    expect(engine.getState().pendingCount).toBe(0);
    expect(engine.getState().syncedCount).toBe(1);
  });
});
