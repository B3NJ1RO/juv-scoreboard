import { describe, expect, it } from 'vitest';
import {
  getBulkSyntheticMovementId,
  mergeServerMovementsIntoSnapshot,
  projectScoreboard,
} from '@/services/offline';
import {
  makeGroup,
  makeOutboxOperation,
  makeScoreMovement,
  makeSnapshot,
} from './offlineTestUtils';

describe('Proyección offline (snapshot canónico + outbox)', () => {
  it('aplica un movimiento pendiente y lo marca como pendiente sin tocar el snapshot', () => {
    const snapshot = makeSnapshot();
    const operation = makeOutboxOperation({
      id: 'op-pending',
      type: 'record_score',
      payload: {
        groupId: 'group-a',
        points: 25,
        operationType: 'quick',
        reason: 'Manual offline',
      },
    });

    const projected = projectScoreboard(snapshot, [operation]);

    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(
      35
    );
    expect(projected.pendingMovementIds.has('op-pending')).toBe(true);
    expect(projected.pendingGroupIds.has('group-a')).toBe(true);
    expect(projected.appliedOperationIds).toContain('op-pending');
    expect(
      projected.movements.find((movement) => movement.id === 'op-pending')
    ).toMatchObject({
      points: 25,
      group_id: 'group-a',
      client_operation_id: 'op-pending',
      score_epoch: 3,
    });

    // El snapshot canónico nunca se muta con la cola optimista.
    expect(snapshot.groups.find((group) => group.id === 'group-a')?.score).toBe(10);
    expect(snapshot.movements).toHaveLength(0);
  });

  it('no duplica un movimiento recibido por servidor cuando el snapshot ya lo incluye', () => {
    const serverMovement = makeScoreMovement({
      id: 'op-synced',
      points: 25,
      client_operation_id: 'op-synced',
    });
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 35 })],
      movements: [serverMovement],
    });
    const synced = makeOutboxOperation({
      id: 'op-synced',
      status: 'synced',
      resultMovements: [serverMovement],
    });

    const projected = projectScoreboard(snapshot, [synced]);

    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(35);
    expect(projected.movements).toHaveLength(1);
    expect(projected.pendingMovementIds.size).toBe(0);
  });

  it('aplica una puntuación global a todos los grupos objetivo y marca un movimiento sintético por grupo', () => {
    const snapshot = makeSnapshot();
    const operation = makeOutboxOperation({
      id: 'op-bulk',
      type: 'record_bulk_score',
      payload: {
        points: 10,
        reason: 'Global offline',
        targetGroupIds: ['group-a', 'group-b'],
      },
    });

    const projected = projectScoreboard(snapshot, [operation]);

    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(20);
    expect(projected.groups.find((group) => group.id === 'group-b')?.score).toBe(30);
    expect(projected.pendingMovementIds.has(getBulkSyntheticMovementId('op-bulk', 'group-a'))).toBe(
      true
    );
    expect(projected.pendingMovementIds.has(getBulkSyntheticMovementId('op-bulk', 'group-b'))).toBe(
      true
    );
    expect(projected.pendingGroupIds.size).toBe(2);
  });

  it('aplica una reversión local y la marca como pendiente', () => {
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 10 })],
      movements: [
        makeScoreMovement({
          id: 'mov-1',
          group_id: 'group-a',
          points: 5,
          client_operation_id: null,
        }),
      ],
    });
    const operation = makeOutboxOperation({
      id: 'op-undo',
      type: 'undo_movement',
      payload: { movementId: 'mov-1' },
    });

    const projected = projectScoreboard(snapshot, [operation]);

    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(5);
    const undone = projected.movements.find((movement) => movement.id === 'mov-1');
    expect(undone?.undone).toBe(true);
    expect(undone?.undo_client_operation_id).toBe('op-undo');
    expect(projected.pendingMovementIds.has('mov-1')).toBe(true);
  });

  it('ignora operaciones en conflicto: el estado visible sigue siendo el canónico', () => {
    const snapshot = makeSnapshot();
    const conflict = makeOutboxOperation({
      id: 'op-conflict',
      status: 'conflict',
      baseEpoch: 1,
      conflict: {
        kind: 'stale_epoch',
        message: 'La ronda cambió en el servidor.',
        code: null,
        detectedAt: '2026-12-20T20:00:00Z',
        serverFetchedAt: snapshot.fetchedAt,
      },
      payload: {
        groupId: 'group-a',
        points: 999,
        operationType: 'quick' as const,
        reason: null,
      },
    });

    const projected = projectScoreboard(snapshot, [conflict]);

    expect(projected.groups.find((group) => group.id === 'group-a')?.score).toBe(10);
    expect(projected.pendingMovementIds.size).toBe(0);
    expect(projected.movements.some((movement) => movement.id === 'op-conflict')).toBe(
      false
    );
  });

  it('revierte la reversión confirmada por el servidor sin volver a descontar dos veces', () => {
    const undoneMovement = makeScoreMovement({
      id: 'mov-1',
      group_id: 'group-a',
      points: 5,
      undone: true,
      undone_at: '2026-12-20T20:05:00Z',
      undone_by: 'admin-1',
      undo_client_operation_id: 'op-undo',
    });
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 5 })],
      movements: [undoneMovement],
    });

    const merged = mergeServerMovementsIntoSnapshot(
      snapshot,
      [undoneMovement],
      '2026-12-20T20:06:00Z'
    );

    expect(merged.groups.find((group) => group.id === 'group-a')?.score).toBe(5);
    expect(merged.movements).toHaveLength(1);
  });

  it('fusiona movimientos del servidor exactamente una vez', () => {
    const snapshot = makeSnapshot({
      groups: [makeGroup('group-a', { score: 0 })],
      movements: [],
    });
    const movement = makeScoreMovement({
      id: 'mov-new',
      group_id: 'group-a',
      points: 7,
    });

    const first = mergeServerMovementsIntoSnapshot(
      snapshot,
      [movement],
      '2026-12-20T20:06:00Z'
    );
    const second = mergeServerMovementsIntoSnapshot(
      first,
      [movement],
      '2026-12-20T20:07:00Z'
    );

    expect(first.groups.find((group) => group.id === 'group-a')?.score).toBe(7);
    expect(second.groups.find((group) => group.id === 'group-a')?.score).toBe(7);
    expect(second.movements).toHaveLength(1);
  });
});
