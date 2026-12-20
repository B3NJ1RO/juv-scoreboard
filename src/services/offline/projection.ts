import type {
  GroupRow,
  ScoreMovementRow,
} from '@/types/database';
import type {
  OfflineSnapshot,
  OutboxOperation,
  ProjectedScoreboard,
} from './types';

function cloneGroups(groups: GroupRow[]): GroupRow[] {
  return groups.map((group) => ({ ...group }));
}

function cloneMovements(movements: ScoreMovementRow[]): ScoreMovementRow[] {
  return movements.map((movement) => ({ ...movement }));
}

function sortMovementsByRecent(
  movements: ScoreMovementRow[]
): ScoreMovementRow[] {
  return [...movements].sort((a, b) => {
    const byDate = b.created_at.localeCompare(a.created_at);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
}

function sortOperationsStable(operations: OutboxOperation[]): OutboxOperation[] {
  return [...operations].sort((a, b) => {
    const byDate = a.createdAt.localeCompare(b.createdAt);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
}

export function getBulkSyntheticMovementId(
  operationId: string,
  groupId: string
): string {
  return `${operationId}:${groupId}`;
}

/**
 * Proyección pura: snapshot canónico confirmado + cola de operaciones.
 * - pending/syncing se aplican de forma optimista y quedan marcadas como pendientes.
 * - conflict no se aplica: el estado visible sigue siendo el canónico del servidor.
 * - synced solo se usa como recibo temporal si el snapshot aún no incluye el
 *   movimiento devuelto por el servidor (evita parpadeos antes del refresco).
 */
export function projectScoreboard(
  snapshot: OfflineSnapshot | null,
  operations: OutboxOperation[]
): ProjectedScoreboard {
  if (!snapshot) {
    return {
      competition: null,
      groups: [],
      movements: [],
      pendingMovementIds: new Set(),
      pendingGroupIds: new Set(),
      appliedOperationIds: [],
    };
  }

  const groups = cloneGroups(snapshot.groups);
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const movementMap = new Map(
    cloneMovements(snapshot.movements).map((movement) => [movement.id, movement])
  );
  const pendingMovementIds = new Set<string>();
  const pendingGroupIds = new Set<string>();
  const appliedOperationIds: string[] = [];

  const applyGroupDelta = (groupId: string, delta: number, updatedAt: string) => {
    const group = groupMap.get(groupId);
    if (!group) return;
    group.score += delta;
    if (updatedAt > group.updated_at) group.updated_at = updatedAt;
  };

  const applyServerMovements = (
    resultMovements: ScoreMovementRow[],
    mutateScores: boolean
  ) => {
    for (const movement of resultMovements) {
      const existing = movementMap.get(movement.id);
      if (!existing) {
        movementMap.set(movement.id, { ...movement });
        if (mutateScores) {
          applyGroupDelta(movement.group_id, movement.points, movement.created_at);
        }
      } else if (
        existing.undone !== movement.undone ||
        existing.undone_at !== movement.undone_at ||
        existing.undone_by !== movement.undone_by
      ) {
        const wasUndone = existing.undone;
        const nowUndone = movement.undone;
        movementMap.set(movement.id, { ...existing, ...movement });
        if (mutateScores && !wasUndone && nowUndone) {
          applyGroupDelta(
            movement.group_id,
            -movement.points,
            movement.undone_at ?? movement.created_at
          );
        } else if (mutateScores && wasUndone && !nowUndone) {
          applyGroupDelta(
            movement.group_id,
            movement.points,
            movement.created_at
          );
        }
      }
    }
  };

  for (const operation of sortOperationsStable(operations)) {
    if (operation.status === 'synced') {
      if (operation.resultMovements && operation.resultMovements.length > 0) {
        applyServerMovements(operation.resultMovements, true);
      }
      continue;
    }

    if (operation.status === 'conflict') continue;

    const active =
      operation.status === 'pending' || operation.status === 'syncing';
    if (!active) continue;

    if (operation.type === 'record_score') {
      const { groupId, points, operationType, reason } = operation.payload;
      if (!groupMap.has(groupId)) continue;

      // Si el snapshot confirmado ya refleja el movimiento (por ejemplo, el
      // ACK se perdió pero Realtime o una recarga lo trajeron), no se vuelve a
      // sumar a la proyección; solo se mantiene marcado como pendiente.
      const serverMovement = snapshot.movements.find(
        (movement) =>
          (movement.client_operation_id === operation.id ||
            movement.id === operation.id) &&
          movement.group_id === groupId
      );
      if (serverMovement) {
        pendingMovementIds.add(serverMovement.id);
        pendingGroupIds.add(groupId);
        appliedOperationIds.push(operation.id);
        continue;
      }

      const localMovement: ScoreMovementRow = {
        id: operation.id,
        competition_id: operation.competitionId,
        group_id: groupId,
        points,
        operation_type: operationType,
        reason,
        created_by: operation.operatorId,
        undone: false,
        undone_at: null,
        undone_by: null,
        related_movement_id: null,
        score_epoch: operation.baseEpoch,
        client_operation_id: operation.id,
        undo_client_operation_id: null,
        created_at: operation.createdAt,
      };
      movementMap.set(localMovement.id, localMovement);
      applyGroupDelta(groupId, points, operation.updatedAt);
      pendingMovementIds.add(localMovement.id);
      pendingGroupIds.add(groupId);
      appliedOperationIds.push(operation.id);
      continue;
    }

    if (operation.type === 'record_bulk_score') {
      const { points, reason, targetGroupIds } = operation.payload;
      for (const groupId of targetGroupIds) {
        if (!groupMap.has(groupId)) continue;
        const serverMovement = snapshot.movements.find(
          (movement) =>
            movement.client_operation_id === operation.id &&
            movement.group_id === groupId
        );
        if (serverMovement) {
          pendingMovementIds.add(serverMovement.id);
          pendingGroupIds.add(groupId);
          continue;
        }
        const movementId = getBulkSyntheticMovementId(operation.id, groupId);
        const localMovement: ScoreMovementRow = {
          id: movementId,
          competition_id: operation.competitionId,
          group_id: groupId,
          points,
          operation_type: 'bulk',
          reason,
          created_by: operation.operatorId,
          undone: false,
          undone_at: null,
          undone_by: null,
          related_movement_id: null,
          score_epoch: operation.baseEpoch,
          client_operation_id: operation.id,
          undo_client_operation_id: null,
          created_at: operation.createdAt,
        };
        movementMap.set(movementId, localMovement);
        applyGroupDelta(groupId, points, operation.updatedAt);
        pendingMovementIds.add(movementId);
        pendingGroupIds.add(groupId);
      }
      appliedOperationIds.push(operation.id);
      continue;
    }

    if (operation.type === 'undo_movement') {
      const movement = movementMap.get(operation.payload.movementId);
      if (!movement) continue;
      if (movement.undone) {
        if (movement.undo_client_operation_id === operation.id) {
          pendingMovementIds.add(movement.id);
          pendingGroupIds.add(movement.group_id);
          appliedOperationIds.push(operation.id);
        }
        continue;
      }
      movement.undone = true;
      movement.undone_at = operation.createdAt;
      movement.undone_by = operation.operatorId;
      movement.undo_client_operation_id = operation.id;
      applyGroupDelta(movement.group_id, -movement.points, operation.updatedAt);
      pendingMovementIds.add(movement.id);
      pendingGroupIds.add(movement.group_id);
      appliedOperationIds.push(operation.id);
    }
  }

  return {
    competition: { ...snapshot.competition },
    groups,
    movements: sortMovementsByRecent([...movementMap.values()]),
    pendingMovementIds,
    pendingGroupIds,
    appliedOperationIds,
  };
}

/**
 * Integra movimientos confirmados por el servidor al snapshot canónico.
 * Se usa tras una RPC exitosa o al reconciliar operaciones ya aplicadas
 * cuyo ACK se perdió, sin volver a ejecutar la escritura.
 */
export function mergeServerMovementsIntoSnapshot(
  snapshot: OfflineSnapshot,
  serverMovements: ScoreMovementRow[],
  nowIso: string
): OfflineSnapshot {
  const groups = cloneGroups(snapshot.groups);
  const groupMap = new Map(groups.map((group) => [group.id, group]));
  const movementMap = new Map(
    cloneMovements(snapshot.movements).map((movement) => [movement.id, movement])
  );

  for (const serverMovement of serverMovements) {
    const existing = movementMap.get(serverMovement.id);
    if (!existing) {
      movementMap.set(serverMovement.id, { ...serverMovement });
      const group = groupMap.get(serverMovement.group_id);
      if (group && !serverMovement.undone) {
        group.score += serverMovement.points;
        group.updated_at = nowIso;
      }
      continue;
    }

    const wasUndone = existing.undone;
    const nowUndone = serverMovement.undone;
    movementMap.set(serverMovement.id, { ...existing, ...serverMovement });
    const group = groupMap.get(serverMovement.group_id);
    if (!group) continue;
    if (!wasUndone && nowUndone) {
      group.score -= serverMovement.points;
      group.updated_at = nowIso;
    } else if (wasUndone && !nowUndone) {
      group.score += serverMovement.points;
      group.updated_at = nowIso;
    }
  }

  return {
    ...snapshot,
    groups,
    movements: [...movementMap.values()],
    fetchedAt: snapshot.fetchedAt || nowIso,
  };
}
