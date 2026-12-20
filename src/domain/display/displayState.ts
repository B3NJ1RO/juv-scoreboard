import type {
  CompetitionDisplayStateRow,
  DisplayControlStateRow,
  DisplayScene,
  DisplayTimerAction,
  DisplayTimerStatus,
} from '@/types/database';

export type EffectiveTimerStatus = DisplayTimerStatus | 'expired';

export interface DisplayTimerSnapshot {
  status: EffectiveTimerStatus;
  remainingSeconds: number;
  showMinutes: boolean;
  durationSeconds: number;
  sequence: number;
  lastAction: DisplayTimerAction | null;
}

export interface TimerConfigValidation {
  valid: boolean;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  error?: string;
}

type TimerSource = Pick<
  DisplayControlStateRow,
  | 'timer_status'
  | 'timer_remaining_seconds'
  | 'timer_ends_at'
  | 'timer_show_minutes'
  | 'timer_duration_seconds'
  | 'timer_sequence'
  | 'timer_last_action'
>;

/**
 * Diferencia entre el reloj del servidor y el reloj local. Se suma al reloj
 * local para calcular el tiempo restante sin depender del dispositivo.
 */
export function getServerClockOffsetMs(
  serverNow: string,
  localNowMs: number = Date.now()
): number {
  const serverMs = new Date(serverNow).getTime();
  if (!Number.isFinite(serverMs)) return 0;
  return serverMs - localNowMs;
}

export function resolveTimerSnapshot(
  source: TimerSource,
  offsetMs: number = 0,
  nowMs: number = Date.now()
): DisplayTimerSnapshot {
  const base = {
    showMinutes: source.timer_show_minutes,
    durationSeconds: source.timer_duration_seconds,
    sequence: source.timer_sequence,
    lastAction: source.timer_last_action,
  };

  if (source.timer_status === 'stopped') {
    return {
      ...base,
      status: 'stopped',
      remainingSeconds: 0,
    };
  }

  if (source.timer_status === 'paused') {
    const remaining = Math.max(0, source.timer_remaining_seconds);
    return {
      ...base,
      status: remaining <= 0 ? 'expired' : 'paused',
      remainingSeconds: remaining,
    };
  }

  // running: calcular con la hora del servidor y el instante del dispositivo
  const endsAtMs = source.timer_ends_at
    ? new Date(source.timer_ends_at).getTime()
    : Number.NaN;
  const serverNowMs = nowMs + offsetMs;
  const remaining = Number.isFinite(endsAtMs)
    ? Math.max(0, Math.ceil((endsAtMs - serverNowMs) / 1000))
    : Math.max(0, source.timer_remaining_seconds);

  if (remaining <= 0) {
    return {
      ...base,
      status: 'expired',
      remainingSeconds: 0,
    };
  }

  return {
    ...base,
    status: 'running',
    remainingSeconds: remaining,
  };
}

/**
 * Formato visible del contador:
 * - Con minutos configurados: `MM:SS`.
 * - Solo segundos configurados: únicamente `SS` (sin `00:`).
 */
export function formatTimerDisplay(
  remainingSeconds: number,
  showMinutes: boolean
): string {
  const safeSeconds = Math.max(0, Math.ceil(remainingSeconds));
  if (!showMinutes) {
    return String(safeSeconds);
  }
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getDisplayTimerText(snapshot: DisplayTimerSnapshot): string {
  if (snapshot.status === 'stopped') return '';
  if (snapshot.status === 'expired') return 'Tiempo agotado';
  return formatTimerDisplay(snapshot.remainingSeconds, snapshot.showMinutes);
}

export function isDisplayTimerVisible(snapshot: DisplayTimerSnapshot): boolean {
  return snapshot.status !== 'stopped';
}

export function validateTimerConfig(
  minutesInput: string | number,
  secondsInput: string | number
): TimerConfigValidation {
  const parseInteger = (value: string | number): number | null => {
    const raw = typeof value === 'number' ? String(value) : value.trim();
    if (!/^\d+$/.test(raw)) return null;
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed)) return null;
    return parsed;
  };

  const minutes = parseInteger(minutesInput);
  const seconds = parseInteger(secondsInput);

  if (minutes === null || minutes < 0 || minutes > 999) {
    return {
      valid: false,
      minutes: 0,
      seconds: 0,
      totalSeconds: 0,
      error: 'Los minutos deben ser un número entero entre 0 y 999.',
    };
  }
  if (seconds === null || seconds < 0 || seconds > 59) {
    return {
      valid: false,
      minutes: 0,
      seconds: 0,
      totalSeconds: 0,
      error: 'Los segundos deben ser un número entero entre 0 y 59.',
    };
  }
  const totalSeconds = minutes * 60 + seconds;
  if (totalSeconds <= 0) {
    return {
      valid: false,
      minutes,
      seconds,
      totalSeconds,
      error: 'El tiempo configurado debe ser mayor que cero.',
    };
  }

  return { valid: true, minutes, seconds, totalSeconds };
}

/**
 * La escena de ceremonia solo es efectiva si existe una publicación oficial
 * vigente; en cualquier otro caso se muestra el marcador.
 */
export function resolveActiveScene(
  state:
    | Pick<CompetitionDisplayStateRow, 'scene' | 'ceremony_publication_id'>
    | null
    | undefined,
  hasCeremonyPublication: boolean
): DisplayScene {
  if (!state) return 'scoreboard';
  if (state.scene === 'tutti_frutti') return 'tutti_frutti';
  if (state.scene === 'ceremony' && hasCeremonyPublication) return 'ceremony';
  return 'scoreboard';
}
