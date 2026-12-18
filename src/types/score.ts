export type ScoreActionType = 'quick' | 'manual' | 'bulk' | 'undo';

export type QuickPointValue = 10 | 50 | 100;

export interface ScoreEntry {
  id: string;
  groupId: string;
  delta: number;
  reason?: string;
  timestamp: string;
  appliedBy: string;
  undone: boolean;
}

export interface ScoreAdjustmentPayload {
  groupId?: string; // undefined if bulk applied to all groups
  delta: number;
  reason?: string;
  isBulk?: boolean;
}
