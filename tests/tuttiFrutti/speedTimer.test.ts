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

  it('calcula la proyección de ends_at al duplicar velocidad sin cambiar el restante efectivo', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    const currentEndsAt = now + 100_000;
    const projectedEndsAt = calculateAcceleratedEndsAt(currentEndsAt, now);
    expect(projectedEndsAt).toBe(now + 50_000);
    // Antes: (100 s) * x1 = 100 s. Después: (50 s) * x2 = 100 s.
    expect((currentEndsAt - now) * 1).toBe(
      (projectedEndsAt - now) * 2
    );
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

    // Con x4 el restante efectivo se escala x4 respecto del vencimiento de
    // pared, sin saltos al momento de recibir el envío.
    const accelerated = resolveTuttiTimer(endsAt, 2, 0, clientNow, 120);
    expect(accelerated.multiplier).toBe(4);
    expect(accelerated.remainingSeconds).toBe(120);

    const expired = resolveTuttiTimer(endsAt, 0, 0, clientNow + 40_000);
    expect(expired.isExpired).toBe(true);
    expect(expired.remainingSeconds).toBe(0);
    expect(expired.formattedTime).toBe('00:00');

    const noTimer = resolveTuttiTimer(null, 0, 0, clientNow);
    expect(noTimer.isExpired).toBe(true);
    expect(noTimer.formattedTime).toBe('00:00');
  });

  it('mantiene continuo el contador al recibir envíos y acelera su avance', () => {
    const start = Date.parse('2026-12-20T12:00:00.000Z');
    const baseEndsAt = start + 120_000;

    const beforeFirstSubmit = resolveTuttiTimer(
      new Date(baseEndsAt).toISOString(),
      0,
      0,
      start + 20_000,
      120
    );
    expect(beforeFirstSubmit.remainingSeconds).toBe(100);

    // Primer envío en t=20 s: ends_at se proyecta a la mitad (t+50 s) y el
    // multiplicador pasa a x2. El contador sigue en 100 s, no baja a 50 s.
    const afterFirstSubmitEndsAt = calculateAcceleratedEndsAt(
      baseEndsAt,
      start + 20_000
    );
    const afterFirstSubmit = resolveTuttiTimer(
      new Date(afterFirstSubmitEndsAt).toISOString(),
      1,
      0,
      start + 20_000,
      120
    );
    expect(afterFirstSubmit.remainingSeconds).toBe(100);
    expect(afterFirstSubmit.multiplier).toBe(2);

    // 10 s reales después el contador bajó 20 s (avanza al doble).
    const tenSecondsLater = resolveTuttiTimer(
      new Date(afterFirstSubmitEndsAt).toISOString(),
      1,
      0,
      start + 30_000,
      120
    );
    expect(tenSecondsLater.remainingSeconds).toBe(80);

    // Segundo envío en t=30 s: nuevo ends_at a la mitad y multiplicador x4.
    // El contador se mantiene en 80 s y luego avanza al cuádruple.
    const afterSecondSubmitEndsAt = calculateAcceleratedEndsAt(
      afterFirstSubmitEndsAt,
      start + 30_000
    );
    const afterSecondSubmit = resolveTuttiTimer(
      new Date(afterSecondSubmitEndsAt).toISOString(),
      2,
      0,
      start + 30_000,
      120
    );
    expect(afterSecondSubmit.remainingSeconds).toBe(80);
    expect(afterSecondSubmit.multiplier).toBe(4);

    const fiveSecondsLater = resolveTuttiTimer(
      new Date(afterSecondSubmitEndsAt).toISOString(),
      2,
      0,
      start + 35_000,
      120
    );
    expect(fiveSecondsLater.remainingSeconds).toBe(60);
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
