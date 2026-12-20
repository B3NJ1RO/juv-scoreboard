import { describe, expect, it } from 'vitest';
import {
  calculateAcceleratedEndsAt,
  calculateTuttiMultiplier,
  resolveTuttiCountdown,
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

  it('calcula la cuenta regresiva 3-2-1 antes de habilitar los campos', () => {
    const clientNow = Date.parse('2026-12-20T12:00:00.000Z');
    const startsAt = '2026-12-20T12:00:03.000Z';

    expect(resolveTuttiCountdown(null, 0, clientNow)).toEqual({
      isCountingDown: false,
      seconds: 0,
      isReady: true,
    });

    expect(resolveTuttiCountdown(startsAt, 0, clientNow)).toEqual({
      isCountingDown: true,
      seconds: 3,
      isReady: false,
    });
    expect(resolveTuttiCountdown(startsAt, 0, clientNow + 1_000).seconds).toBe(2);
    expect(resolveTuttiCountdown(startsAt, 0, clientNow + 2_000).seconds).toBe(1);
    expect(
      resolveTuttiCountdown(
        new Date(clientNow + 3_400).toISOString(),
        0,
        clientNow
      ).seconds
    ).toBe(3);
    expect(resolveTuttiCountdown(startsAt, 0, clientNow + 3_000)).toEqual({
      isCountingDown: false,
      seconds: 0,
      isReady: true,
    });
  });

  it('mantiene el contador en 120 s mientras corre la cuenta regresiva', () => {
    const clientNow = Date.parse('2026-12-20T12:00:00.000Z');
    const startsAtMs = clientNow + 3_000;
    const endsAt = new Date(startsAtMs + 120_000).toISOString();

    const duringCountdown = resolveTuttiTimer(
      endsAt,
      0,
      0,
      clientNow,
      120
    );
    expect(duringCountdown.remainingSeconds).toBe(120);
    expect(duringCountdown.formattedTime).toBe('02:00');
    expect(duringCountdown.isExpired).toBe(false);

    const atStart = resolveTuttiTimer(endsAt, 0, 0, startsAtMs, 120);
    expect(atStart.remainingSeconds).toBe(120);

    const oneSecondLater = resolveTuttiTimer(
      endsAt,
      0,
      0,
      startsAtMs + 1_000,
      120
    );
    expect(oneSecondLater.remainingSeconds).toBe(119);
  });
});
