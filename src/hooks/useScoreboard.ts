import { useState } from 'react';
import type { Group, ScoreEntry } from '@/types';

export interface ScoreboardState {
  groups: Group[];
  history: ScoreEntry[];
  isLoading: boolean;
  isOffline: boolean;
}

export function useScoreboard() {
  const [state] = useState<ScoreboardState>({
    groups: [],
    history: [],
    isLoading: false,
    isOffline: !navigator.onLine,
  });

  return {
    ...state,
  };
}
