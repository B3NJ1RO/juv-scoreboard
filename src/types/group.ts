export interface Group {
  id: string;
  name: string;
  color: string;
  order: number;
  score: number;
  createdAt: string;
  updatedAt: string;
}

export type GroupInput = Omit<Group, 'id' | 'score' | 'createdAt' | 'updatedAt'>;
