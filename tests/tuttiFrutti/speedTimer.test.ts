import { describe, expect, it } from 'vitest';
import {
  calculateAcceleratedEndsAt,
  calculateTuttiMultiplier,
  resolveTuttiTimer,
} from '@/domain/tuttiFrutti/speedTimer';

describe('Tutti Frutti - contador y aceleración', () => {
  it('calcula el multiplicador exponencial por envíos (x1, x2, x4, x8…)', () => {
    expect(calculateTuttiMultiplier(0)).toBe(1);
    expect(calculateTuttiMultiplier(1)).toBe(2);
    expect(calculateTuttiMultiplier(2)).toBe(4);
    expect(calculateTuttiMultiplier(3)).toBe(8);
    expect(calculateTuttiMultiplier(4)).toBe(16);
  });

  it('divide exactamente entre 2 el tiempo restante al recibir un envío', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    const currentEndsAt = now + 100_000;
    expect(calculateAcceleratedEndsAt(currentEndsAt, now)).toBe(now + 50_000);
  });

  it('no extiende el tiempo si ya expiró', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    expect(calculateAcceleratedEndsAt(now - 5_000, now)).toBe(now);
    expect(calculateAcceleratedEndsAt(now, now)).toBe(now);
  });

  it('resuelve el tiempo restante formateado y vencido', () => {
    const clientNow = Date.parse('2026-12-20T12:00:00.000Z');
    const endsAt = '2026-12-20T12:00:35.000Z';
    const active = resolveTuttiTimer(endsAt, 0, 0, clientNow);
    expect(active).toMatchObject({
      remainingSeconds: 35,
      isExpired: false,
      multiplier: 1,
      formattedTime: '00:35',
    });

    const accelerated = resolveTuttiTimer(endsAt, 2, 0, clientNow);
    expect(accelerated.multiplier).toBe(4);
    expect(accelerated.remainingSeconds).toBe(35);

    const expired = resolveTuttiTimer(endsAt, 0, 0, clientNow + 40_000);
    expect(expired.isExpired).toBe(true);
    expect(expired.remainingSeconds).toBe(0);
    expect(expired.formattedTime).toBe('00:00');

    const noTimer = resolveTuttiTimer(null, 0, 0, clientNow);
    expect(noTimer.isExpired).toBe(true);
    expect(noTimer.formattedTime).toBe('00:00');
  });

  it('ajusta el tiempo con el desfase de reloj del servidor', () => {
    const clientNow = Date.parse('2026-12-20T12:00:00.000Z');
    const endsAt = '2026-12-20T12:00:30.000Z';
    const behind = resolveTuttiTimer(endsAt, 0, 10_000, clientNow);
    expect(behind.remainingSeconds).toBe(20);
  });
});
