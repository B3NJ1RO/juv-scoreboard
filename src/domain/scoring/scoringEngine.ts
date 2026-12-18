import type {
  Group,
  ScoreMovement,
  ScoreOperationType,
  QuickPointValue,
  RankedGroup,
} from '@/types';

/**
 * Generates a unique identifier for score movements.
 */
export function generateMovementId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mov-${crypto.randomUUID()}`;
  }
  return `mov-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

export interface CreateMovementParams {
  groupId: string;
  points: number;
  operationType?: ScoreOperationType;
  responsibleUser: string;
  reason?: string;
  timestamp?: string;
}

/**
 * Creates a single score movement.
 * - Allows positive, zero, and negative values.
 * - Reason is strictly optional (Requirement 9).
 */
export function createScoreMovement(params: CreateMovementParams): ScoreMovement {
  return {
    id: generateMovementId(),
    groupId: params.groupId,
    points: params.points,
    operationType: params.operationType ?? 'custom',
    responsibleUser: params.responsibleUser.trim() || 'Desconocido',
    timestamp: params.timestamp ?? new Date().toISOString(),
    reason: params.reason?.trim() || undefined,
    undone: false,
  };
}

/**
 * Creates a quick point movement (+/- 10, 50, 100).
 */
export function createQuickScoreMovement(
  groupId: string,
  quickPoints: QuickPointValue | -10 | -50 | -100,
  responsibleUser: string,
  reason?: string
): ScoreMovement {
  return createScoreMovement({
    groupId,
    points: quickPoints,
    operationType: 'quick',
    responsibleUser,
    reason,
  });
}

export interface CreateBulkMovementParams {
  groups: Group[];
  points: number;
  responsibleUser: string;
  reason?: string;
  activeOnly?: boolean;
}

/**
 * Creates score movements for all groups simultaneously (Bulk action).
 */
export function createBulkScoreMovements(params: CreateBulkMovementParams): ScoreMovement[] {
  const targetGroups = params.activeOnly !== false
    ? params.groups.filter((g) => g.isActive)
    : params.groups;

  const now = new Date().toISOString();

  return targetGroups.map((group) =>
    createScoreMovement({
      groupId: group.id,
      points: params.points,
      operationType: 'bulk',
      responsibleUser: params.responsibleUser,
      reason: params.reason || `Puntuación global (${params.points > 0 ? `+${params.points}` : params.points} pts)`,
      timestamp: now,
    })
  );
}

/**
 * Calculates current aggregate scores for all groups based on non-undone movements.
 * Negative scores are fully supported without any minimum threshold (Requirement 5).
 */
export function calculateGroupScores(
  groups: Group[],
  movements: ScoreMovement[]
): Map<string, number> {
  const scores = new Map<string, number>();

  // Initialize all groups with score 0
  for (const group of groups) {
    scores.set(group.id, 0);
  }

  // Aggregate active movements
  for (const movement of movements) {
    if (!movement.undone) {
      const current = scores.get(movement.groupId) ?? 0;
      scores.set(movement.groupId, current + movement.points);
    }
  }

  return scores;
}

/**
 * Calculates the leaderboard ranking, resolving ties with standard competition ranking ("1224" ranking).
 * Example:
 * If Group A (800 pts) and Group B (800 pts) tie, both get Rank 1.
 * Group C (700 pts) gets Rank 3.
 */
export function calculateStandings(
  groups: Group[],
  movements: ScoreMovement[],
  activeOnly: boolean = true
): RankedGroup[] {
  const targetGroups = activeOnly ? groups.filter((g) => g.isActive) : groups;
  const scores = calculateGroupScores(targetGroups, movements);

  // Map groups with their calculated scores
  const evaluated = targetGroups.map((group) => ({
    group: {
      ...group,
      score: scores.get(group.id) ?? 0,
    },
    score: scores.get(group.id) ?? 0,
  }));

  // Sort descending by score. In case of identical scores, preserve alphabetical/name order
  evaluated.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.group.name.localeCompare(b.group.name);
  });

  // Calculate ranks and ties
  const ranked: RankedGroup[] = [];

  for (let i = 0; i < evaluated.length; i++) {
    const current = evaluated[i]!;

    // Find all other groups with the exact same score
    const tiedWith = evaluated
      .filter((other) => other.group.id !== current.group.id && other.score === current.score)
      .map((other) => other.group.id);

    const isTied = tiedWith.length > 0;

    // Competition ranking:
    // If first element, rank = 1
    // If same score as previous element, same rank
    // Otherwise, rank is 1-based index (i + 1)
    let rank: number;
    if (i === 0) {
      rank = 1;
    } else {
      const previous = evaluated[i - 1]!;
      if (current.score === previous.score) {
        rank = ranked[i - 1]!.rank;
      } else {
        rank = i + 1;
      }
    }

    ranked.push({
      group: current.group,
      score: current.score,
      rank,
      isTied,
      tiedWithGroupIds: tiedWith,
    });
  }

  return ranked;
}

export interface UndoValidationResult {
  canUndo: boolean;
  error?: string;
  movement?: ScoreMovement;
}

/**
 * Validates whether a movement can be undone.
 */
export function validateUndoMovement(
  movementId: string,
  movements: ScoreMovement[]
): UndoValidationResult {
  const target = movements.find((m) => m.id === movementId);

  if (!target) {
    return {
      canUndo: false,
      error: `No se encontró ningún movimiento con el identificador "${movementId}".`,
    };
  }

  if (target.undone) {
    return {
      canUndo: false,
      error: `El movimiento "${movementId}" ya fue revertido previamente el ${target.undoneAt || 'momento anterior'}.`,
      movement: target,
    };
  }

  return {
    canUndo: true,
    movement: target,
  };
}

export interface UndoExecutionResult {
  updatedMovements: ScoreMovement[];
  undoneMovement: ScoreMovement;
}

/**
 * Executes an undo operation on a valid movement.
 * Throws an Error if validation fails.
 */
export function executeUndoMovement(
  movementId: string,
  movements: ScoreMovement[],
  responsibleUser: string
): UndoExecutionResult {
  const validation = validateUndoMovement(movementId, movements);

  if (!validation.canUndo || !validation.movement) {
    throw new Error(validation.error || 'No se puede revertir el movimiento.');
  }

  const now = new Date().toISOString();
  const undoneMovement: ScoreMovement = {
    ...validation.movement,
    undone: true,
    undoneAt: now,
    undoneBy: responsibleUser.trim() || 'Sistema',
  };

  const updatedMovements = movements.map((m) =>
    m.id === movementId ? undoneMovement : m
  );

  return {
    updatedMovements,
    undoneMovement,
  };
}
