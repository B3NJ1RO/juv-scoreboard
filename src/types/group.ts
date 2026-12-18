export interface Group {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  order?: number;
  score: number;
  createdAt?: string;
  updatedAt?: string;
}

export type GroupInput = Omit<Group, 'id' | 'createdAt' | 'updatedAt'>;

export interface GroupValidationResult {
  isValid: boolean;
  errors: string[];
}
