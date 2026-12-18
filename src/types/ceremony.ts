import type { Group } from './group';

export type CeremonyPhase = 'idle' | 'standings' | 'podium' | 'concluded';

export interface AwardStanding {
  rank: number;
  group: Group;
  score: number;
  isTied: boolean;
  tiedWithGroupIds?: string[];
}
