import { describe, expect, it } from 'vitest';
import type { DisplayControlStateRow } from '@/types/database';
import {
  formatTimerDisplay,
  getDisplayTimerText,
  getServerClockOffsetMs,
  isDisplayTimerVisible,
  resolveActiveScene,
  resolveTimerSnapshot,
  validateTimerConfig,
} from '@/domain/display';

const makeState = (
  overrides: Partial<DisplayControlStateRow> = {}
): DisplayControlStateRow => ({
  competition_id: 'competition-1',
  scene: 'scoreboard',
  ceremony_publication_id: null,
  timer_status: 'stopped',
  timer_duration_seconds: 0,
  timer_remaining_seconds: 0,
  timer_ends_at: null,
  timer_show_minutes: false,
  timer_sequence: 0,
  timer_last_action: null,
  updated_at: '2026-12-19T20:00:00Z',
  server_now: '2026-12-19T20:00:00Z',
  ...overrides,
});

describe('Contador compartido y sincronizado', () => {
  it('calcula el desfase entre la hora del servidor y la local', () => {
    const server = '2026-12-19T20:00:10.000Z';
    const local = new Date('2026-12-19T20:00:00.000Z').getTime();
    expect(getServerClockOffsetMs(server, local)).toBe(10_000);
  });

  it('calcula el tiempo restante de un contador en marcha con el reloj del servidor', () => {
    const state = makeState({
      timer_status: 'running',
      timer_duration_seconds: 90,
      timer_remaining_seconds: 90,
      timer_ends_at: '2026-12-19T20:01:30.000Z',
      timer_show_minutes: true,
      timer_sequence: 1,
      timer_last_action: 'start',
    });
    const localNow = new Date('2026-12-19T20:00:20.000Z').getTime();

    const snapshot = resolveTimerSnapshot(state, 0, localNow);

    expect(snapshot.status).toBe('running');
    expect(snapshot.remainingSeconds).toBe(70);
    expect(snapshot.sequence).toBe(1);
    expect(snapshot.lastAction).toBe('start');
    expect(getDisplayTimerText(snapshot)).toBe('01:10');
  });

  it('marca expirado al agotarse el tiempo de un contador en marcha', () => {
    const state = makeState({
      timer_status: 'running',
      timer_ends_at: '2026-12-19T20:00:10.000Z',
      timer_show_minutes: true,
    });
    const snapshot = resolveTimerSnapshot(
      state,
      0,
      new Date('2026-12-19T20:00:15.000Z').getTime()
    );

    expect(snapshot.status).toBe('expired');
    expect(snapshot.remainingSeconds).toBe(0);
    expect(getDisplayTimerText(snapshot)).toBe('Tiempo agotado');
  });

  it('conserva el tiempo restante en pausa y lo suma al reanudar/agregar 30 s', () => {
    const paused = resolveTimerSnapshot(
      makeState({
        timer_status: 'paused',
        timer_remaining_seconds: 45,
        timer_show_minutes: true,
        timer_sequence: 3,
        timer_last_action: 'add_30',
      }),
      0,
      Date.now()
    );
    expect(paused.status).toBe('paused');
    expect(paused.remainingSeconds).toBe(45);
    expect(getDisplayTimerText(paused)).toBe('00:45');

    const running = resolveTimerSnapshot(
      makeState({
        timer_status: 'running',
        timer_ends_at: '2026-12-19T20:01:15.000Z',
        timer_show_minutes: true,
        timer_sequence: 4,
        timer_last_action: 'add_30',
      }),
      0,
      new Date('2026-12-19T20:00:00.000Z').getTime()
    );
    expect(running.status).toBe('running');
    expect(running.remainingSeconds).toBe(75);
    expect(getDisplayTimerText(running)).toBe('01:15');
    expect(running.sequence).toBe(4);
    expect(running.lastAction).toBe('add_30');
  });

  it('oculta el contador cuando está detenido', () => {
    const snapshot = resolveTimerSnapshot(makeState(), 0, Date.now());
    expect(snapshot.status).toBe('stopped');
    expect(isDisplayTimerVisible(snapshot)).toBe(false);
    expect(getDisplayTimerText(snapshot)).toBe('');
  });

  it('muestra solo SS sin 00 cuando no hay minutos configurados', () => {
    expect(formatTimerDisplay(45, false)).toBe('45');
    expect(formatTimerDisplay(45, true)).toBe('00:45');
    expect(formatTimerDisplay(125, true)).toBe('02:05');
    expect(formatTimerDisplay(125, false)).toBe('125');
    const snapshot = resolveTimerSnapshot(
      makeState({
        timer_status: 'paused',
        timer_remaining_seconds: 45,
        timer_show_minutes: false,
      }),
      0,
      Date.now()
    );
    expect(getDisplayTimerText(snapshot)).toBe('45');
    expect(getDisplayTimerText(snapshot)).not.toContain(':');
  });

  it('valida minutos y segundos configurados por separado', () => {
    expect(validateTimerConfig(1, 30)).toMatchObject({
      valid: true,
      minutes: 1,
      seconds: 30,
      totalSeconds: 90,
    });
    expect(validateTimerConfig(0, 45)).toMatchObject({
      valid: true,
      minutes: 0,
      seconds: 45,
      totalSeconds: 45,
    });
    expect(validateTimerConfig(0, 0).valid).toBe(false);
    expect(validateTimerConfig(1, 60).valid).toBe(false);
    expect(validateTimerConfig(-1, 10).valid).toBe(false);
    expect(validateTimerConfig(1000, 0).valid).toBe(false);
    expect(validateTimerConfig('abc', 10).valid).toBe(false);
  });
});

describe('Escena activa de /display', () => {
  it('muestra ceremonia solo con escena ceremony y publicación oficial', () => {
    expect(
      resolveActiveScene(
        { scene: 'ceremony', ceremony_publication_id: 'pub-1' },
        true
      )
    ).toBe('ceremony');
    expect(
      resolveActiveScene(
        { scene: 'ceremony', ceremony_publication_id: 'pub-1' },
        false
      )
    ).toBe('scoreboard');
    expect(
      resolveActiveScene(
        { scene: 'scoreboard', ceremony_publication_id: 'pub-1' },
        true
      )
    ).toBe('scoreboard');
    expect(
      resolveActiveScene(
        { scene: 'tutti_frutti', ceremony_publication_id: null },
        false
      )
    ).toBe('tutti_frutti');
    expect(
      resolveActiveScene(
        { scene: 'tutti_frutti', ceremony_publication_id: 'pub-1' },
        true
      )
    ).toBe('tutti_frutti');
    expect(resolveActiveScene(null, true)).toBe('scoreboard');
  });
});
