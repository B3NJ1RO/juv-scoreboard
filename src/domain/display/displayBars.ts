import type { GroupRow, ScoreMovementRow } from '@/types/database';
import { sortGroupsForDisplay } from './displaySelectors';

export type BarSegmentTone = 'positive' | 'negative';

/**
 * Segmento visual de una franja. No expone cifras de puntos: solo identidad,
 * tono (suma/resta) y ancho proporcional al valor absoluto del movimiento.
 */
export interface DisplayBarSegment {
  id: string;
  tone: BarSegmentTone;
  width: number;
}

export interface DisplayGroupBars {
  group: GroupRow;
  segments: DisplayBarSegment[];
  hasMovements: boolean;
}

/**
 * Un movimiento cuenta para la ronda vigente si no fue revertido y pertenece
 * a la época actual de la competencia.
 */
export function isMovementInEpoch(
  movement: Pick<ScoreMovementRow, 'undone' | 'score_epoch'>,
  scoreEpoch: number
): boolean {
  return !movement.undone && (movement.score_epoch ?? 0) === scoreEpoch;
}

export function getEpochMovements(
  movements: ScoreMovementRow[],
  scoreEpoch: number
): ScoreMovementRow[] {
  return movements.filter((movement) => isMovementInEpoch(movement, scoreEpoch));
}

/**
 * Construye los segmentos de cada grupo. El ancho es proporcional al valor
 * absoluto de los puntos del movimiento y todos los segmentos suman 100 %.
 * Los grupos sin movimientos devuelven una lista vacía (franja neutra).
 */
export function buildGroupBarSegments(
  movements: ScoreMovementRow[],
  scoreEpoch: number
): Map<string, DisplayBarSegment[]> {
  const byGroup = new Map<string, ScoreMovementRow[]>();

  for (const movement of getEpochMovements(movements, scoreEpoch)) {
    const list = byGroup.get(movement.group_id);
    if (list) list.push(movement);
    else byGroup.set(movement.group_id, [movement]);
  }

  const segmentsByGroup = new Map<string, DisplayBarSegment[]>();

  for (const [groupId, groupMovements] of byGroup) {
    const ordered = [...groupMovements].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    const totalWeight = ordered.reduce(
      (sum, movement) => sum + Math.abs(movement.points),
      0
    );

    const segments: DisplayBarSegment[] =
      totalWeight <= 0
        ? []
        : ordered
            .filter((movement) => movement.points !== 0)
            .map((movement) => ({
              id: movement.id,
              tone: movement.points > 0 ? 'positive' : 'negative',
              width: (Math.abs(movement.points) / totalWeight) * 100,
            }));

    segmentsByGroup.set(groupId, segments);
  }

  return segmentsByGroup;
}

/**
 * Lista estática de grupos activos en `display_order` (nunca por puntos) con
 * sus franjas de movimientos de la ronda vigente.
 */
export function getDisplayGroupBars(
  groups: GroupRow[],
  movements: ScoreMovementRow[],
  scoreEpoch: number
): DisplayGroupBars[] {
  const segmentsByGroup = buildGroupBarSegments(movements, scoreEpoch);
  const visibleGroups = sortGroupsForDisplay(groups).filter(
    (group) => group.is_active
  );

  return visibleGroups.map((group) => {
    const segments = segmentsByGroup.get(group.id) ?? [];
    return {
      group,
      segments,
      hasMovements: segments.length > 0,
    };
  });
}

/**
 * Ordena los grupos (incluidos inactivos) para la gestión de `display_order`.
 */
export function getOrderedGroups(groups: GroupRow[]): GroupRow[] {
  return sortGroupsForDisplay(groups);
}

export function moveGroupInOrder(
  groups: GroupRow[],
  groupId: string,
  direction: 'up' | 'down'
): GroupRow[] {
  const ordered = sortGroupsForDisplay(groups);
  const index = ordered.findIndex((group) => group.id === groupId);
  if (index < 0) return ordered;

  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= ordered.length) return ordered;

  const reordered = [...ordered];
  const [moved] = reordered.splice(index, 1);
  if (!moved) return ordered;
  reordered.splice(targetIndex, 0, moved);
  return reordered;
}
