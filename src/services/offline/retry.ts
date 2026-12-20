import type { SyncConflict } from './types';

export const SYNC_RETRY_BASE_MS = 1_000;
export const SYNC_RETRY_MAX_MS = 60_000;
export const SYNC_SYNCING_LEASE_MS = 30_000;

const CONFLICT_CODES = new Set([
  '22023', // invalid_parameter_value (grupo inactivo, competencia no activa, etc.)
  '23503', // foreign_key_violation
  '23505', // unique_violation (identificador reutilizado con otros datos)
  '23514', // check_violation
  '42501', // insufficient_privilege (rol sin permiso)
  '42P01', // undefined_table
  '42703', // undefined_column
  'P0001', // raise_exception de negocio
  'P0002', // no_data_found
  'P0004', // assert_failure
]);

const RETRYABLE_CODES = new Set([
  'PGRST000',
  'PGRST001',
  'PGRST002',
  'PGRST003',
  'PGRST301',
  'PGRST302',
  '500',
  '502',
  '503',
  '504',
  '429',
  '401',
]);

export interface SyncFailure {
  code: string | null;
  message: string;
  retryable: boolean;
}

export function computeRetryDelayMs(attemptNumber: number): number {
  const attempt = Math.max(1, Math.floor(attemptNumber));
  return Math.min(SYNC_RETRY_MAX_MS, SYNC_RETRY_BASE_MS * 2 ** (attempt - 1));
}

function looksLikeNetworkFailure(message: string): boolean {
  const normalized = message.toLowerCase();
  return [
    'failed to fetch',
    'fetch failed',
    'networkerror',
    'network request failed',
    'load failed',
    'timeout',
    'timed out',
    'offline',
    'connection',
    'econnrefused',
    'enotfound',
    'socket',
  ].some((token) => normalized.includes(token));
}

/**
 * Clasifica errores del servidor/red:
 * - retryable=true => reintento con backoff exponencial (sin marcar synced).
 * - retryable=false => conflicto de negocio/permiso que requiere decisión humana.
 */
export function classifySyncFailure(error: unknown): SyncFailure {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      code: null,
      message:
        error instanceof Error
          ? error.message
          : 'Sin conexión; el reintento queda programado.',
      retryable: true,
    };
  }

  if (error && typeof error === 'object') {
    const candidate = error as {
      code?: unknown;
      message?: unknown;
      retryable?: unknown;
    };
    const code =
      typeof candidate.code === 'string' && candidate.code.length > 0
        ? candidate.code
        : null;
    const message =
      typeof candidate.message === 'string'
        ? candidate.message
        : 'Error desconocido durante la sincronización.';

    if (typeof candidate.retryable === 'boolean') {
      return { code, message, retryable: candidate.retryable };
    }
    if (code && CONFLICT_CODES.has(code)) {
      return { code, message, retryable: false };
    }
    if (code && RETRYABLE_CODES.has(code)) {
      return { code, message, retryable: true };
    }
    if (code && (code.startsWith('08') || code.startsWith('57P'))) {
      return { code, message, retryable: true };
    }
    if (looksLikeNetworkFailure(message)) {
      return { code, message, retryable: true };
    }
    if (code) {
      // Código desconocido: se considera reintentable para no perder datos;
      // la UI permite resolver/discardar manualmente tras varios intentos.
      return { code, message, retryable: true };
    }
    return { code: null, message, retryable: true };
  }

  return {
    code: null,
    message:
      typeof error === 'string'
        ? error
        : 'Error desconocido durante la sincronización.',
    retryable: true,
  };
}

export function conflictFromFailure(options: {
  kind: SyncConflict['kind'];
  code: string | null;
  message: string;
  nowIso: string;
  serverFetchedAt: string | null;
}): SyncConflict {
  return {
    kind: options.kind,
    code: options.code,
    message: options.message,
    detectedAt: options.nowIso,
    serverFetchedAt: options.serverFetchedAt,
  };
}
