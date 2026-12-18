import type { Group } from './group';

export type ScoreOperationType = 'quick' | 'custom' | 'bulk' | 'undo';

export type QuickPointValue = 10 | 50 | 100;

export interface ScoreMovement {
  id: string;
  groupId: string;
  points: number; // Positive or negative integer, no minimum floor
  operationType: ScoreOperationType;
  responsibleUser: string;
  timestamp: string; // ISO 8601 string
  reason?: string; // Optional: no requirement to justify movements
  undone: boolean;
  undoneAt?: string;
  undoneBy?: string;
  relatedMovementId?: string;
}

// Backward-compatible alias
export type ScoreEntry = ScoreMovement & {
  delta?: number;
  appliedBy?: string;
};

export interface RankedGroup {
  group: Group;
  score: number;
  rank: number;
  isTied: boolean;
  tiedWithGroupIds: string[];
}

export interface ScoreAdjustmentPayload {
  groupId?: string; // undefined if bulk applied to all groups
  points: number;
  operationType?: ScoreOperationType;
  responsibleUser: string;
  reason?: string;
}

export interface UndoResult {
  undoneMovement: ScoreMovement;
  reversalMovement?: ScoreMovement;
}
