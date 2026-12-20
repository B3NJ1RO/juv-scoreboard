import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifySyncFailure,
  computeRetryDelayMs,
} from '@/services/offline/retry';

describe('Clasificación y backoff de sincronización', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calcula backoff exponencial con techo de 60 segundos', () => {
    expect(computeRetryDelayMs(1)).toBe(1_000);
    expect(computeRetryDelayMs(2)).toBe(2_000);
    expect(computeRetryDelayMs(3)).toBe(4_000);
    expect(computeRetryDelayMs(5)).toBe(16_000);
    expect(computeRetryDelayMs(10)).toBe(60_000);
    expect(computeRetryDelayMs(0)).toBe(1_000);
  });

  it('marca errores de red como reintentables', () => {
    expect(classifySyncFailure(new Error('Failed to fetch')).retryable).toBe(true);
    expect(classifySyncFailure({ message: 'network request failed' }).retryable).toBe(
      true
    );
    expect(
      classifySyncFailure({ message: 'boom', code: 'PGRST301' }).retryable
    ).toBe(true);
  });

  it('marca errores de negocio como conflicto no reintentable', () => {
    expect(classifySyncFailure({ message: 'x', code: 'P0001' }).retryable).toBe(false);
    expect(classifySyncFailure({ message: 'x', code: '22023' }).retryable).toBe(false);
    expect(classifySyncFailure({ message: 'x', code: '42501' }).retryable).toBe(false);
    expect(
      classifySyncFailure({
        message: 'El movimiento ya fue revertido con anterioridad.',
        code: 'P0001',
      }).retryable
    ).toBe(false);
  });

  it('marca códigos desconocidos como reintentables para no perder datos', () => {
    expect(classifySyncFailure({ message: 'error inesperado', code: 'X0001' }).retryable).toBe(
      true
    );
  });

  it('detecta que el navegador está fuera de línea', () => {
    vi.stubGlobal('navigator', { onLine: false });
    const failure = classifySyncFailure({ message: 'offline' });
    expect(failure.retryable).toBe(true);
    expect(failure.message).toContain('Sin conexión');
  });
});
