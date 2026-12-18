export const MAX_MOVEMENT_REASON_LENGTH = 300;
export const MIN_POSTGRES_INT = -2147483648;
export const MAX_POSTGRES_INT = 2147483647;

export interface ScoreInputValidation {
  valid: boolean;
  value: number | null;
  error?: string;
}

export function parseScoreInput(rawValue: string | number): ScoreInputValidation {
  const normalized = typeof rawValue === 'string' ? rawValue.trim() : rawValue;

  if (normalized === '' || (typeof normalized === 'string' && !/^-?\d+$/.test(normalized))) {
    return { valid: false, value: null, error: 'Ingresa un número entero válido.' };
  }

  const value = typeof normalized === 'number' ? normalized : Number(normalized);

  if (!Number.isInteger(value)) {
    return { valid: false, value: null, error: 'La cantidad debe ser un número entero.' };
  }

  if (value === 0) {
    return { valid: false, value: null, error: 'La cantidad no puede ser cero.' };
  }

  if (value < MIN_POSTGRES_INT || value > MAX_POSTGRES_INT) {
    return { valid: false, value: null, error: 'La cantidad está fuera del rango permitido.' };
  }

  return { valid: true, value };
}

export function normalizeMovementReason(reason?: string | null): string | undefined {
  const trimmed = reason?.trim();
  return trimmed ? trimmed : undefined;
}

export function validateMovementReason(reason?: string | null): string | null {
  const normalized = normalizeMovementReason(reason);
  if (normalized && normalized.length > MAX_MOVEMENT_REASON_LENGTH) {
    return `La nota opcional no puede superar ${MAX_MOVEMENT_REASON_LENGTH} caracteres.`;
  }
  return null;
}

export class PendingActionTracker {
  private readonly pending = new Set<string>();

  tryStart(key: string): boolean {
    if (this.pending.has(key)) return false;
    this.pending.add(key);
    return true;
  }

  finish(key: string): void {
    this.pending.delete(key);
  }

  has(key: string): boolean {
    return this.pending.has(key);
  }

  clear(): void {
    this.pending.clear();
  }
}
