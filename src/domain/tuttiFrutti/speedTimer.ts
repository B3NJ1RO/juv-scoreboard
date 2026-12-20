import { TUTTI_FRUTTI_COUNTDOWN_SECONDS } from '@/types/tuttiFrutti';

export interface TuttiTimerSnapshot {
  remainingSeconds: number;
  isExpired: boolean;
  multiplier: number;
  formattedTime: string; // "MM:SS" o "SS"
}

export interface TuttiCountdownSnapshot {
  isCountingDown: boolean;
  seconds: number; // 3, 2, 1 mientras la cuenta regresiva está activa; 0 si terminó
  isReady: boolean;
}

/**
 * Cuenta regresiva 3-2-1 previa al inicio de la ronda.
 * Si no hay `startsAt` (rondas antiguas o fase de revelado), se considera lista
 * para no romper el estado; el bloqueo de fase se controla por `status`.
 */
export function resolveTuttiCountdown(
  startsAtIso: string | null | undefined,
  clockOffsetMs = 0,
  clientNowMs = Date.now()
): TuttiCountdownSnapshot {
  if (!startsAtIso) {
    return { isCountingDown: false, seconds: 0, isReady: true };
  }

  const startsAtMs = new Date(startsAtIso).getTime();
  if (Number.isNaN(startsAtMs)) {
    return { isCountingDown: false, seconds: 0, isReady: true };
  }

  const effectiveServerNowMs = clientNowMs + clockOffsetMs;
  const diffMs = startsAtMs - effectiveServerNowMs;
  if (diffMs <= 0) {
    return { isCountingDown: false, seconds: 0, isReady: true };
  }

  return {
    isCountingDown: true,
    seconds: Math.min(
      TUTTI_FRUTTI_COUNTDOWN_SECONDS,
      Math.ceil(diffMs / 1000)
    ),
    isReady: false,
  };
}

/**
 * Multiplicador exponencial de velocidad según cantidad de grupos terminados:
 * 0 grupos => x1
 * 1 grupo => x2
 * 2 grupos => x4
 * 3 grupos => x8
 * n grupos => 2^n
 */
export function calculateTuttiMultiplier(finishCount: number): number {
  if (finishCount <= 0) return 1;
  return Math.pow(2, finishCount);
}

/**
 * Proyecta el nuevo `ends_at` de pared al duplicar la velocidad tras un envío.
 * El tiempo restante efectivo no cambia: `(ends_at - ahora) * multiplicador`
 * se conserva al mismo instante porque el multiplicador también se duplica.
 * El cliente escala el tiempo restante por `multiplier`, de modo que el
 * contador mantiene su valor y solo avanza más rápido (x2, x4, x8…).
 */
export function calculateAcceleratedEndsAt(
  currentEndsAtMs: number,
  nowMs: number
): number {
  const remaining = Math.max(0, currentEndsAtMs - nowMs);
  if (remaining <= 0) return nowMs;
  return nowMs + Math.floor(remaining / 2);
}

export function resolveTuttiTimer(
  endsAtIso: string | null,
  finishCount: number,
  clockOffsetMs = 0,
  clientNowMs = Date.now(),
  maxRemainingSeconds?: number
): TuttiTimerSnapshot {
  const multiplier = calculateTuttiMultiplier(finishCount);
  if (!endsAtIso) {
    return {
      remainingSeconds: 0,
      isExpired: true,
      multiplier,
      formattedTime: '00:00',
    };
  }

  const endsAtMs = new Date(endsAtIso).getTime();
  if (Number.isNaN(endsAtMs)) {
    return {
      remainingSeconds: 0,
      isExpired: true,
      multiplier,
      formattedTime: '00:00',
    };
  }

  const effectiveServerNowMs = clientNowMs + clockOffsetMs;
  // `ends_at` es el vencimiento de pared a la velocidad actual. Para mostrar
  // el tiempo restante efectivo se escala por el multiplicador: así cada
  // envío duplica la velocidad sin reducir de golpe el contador visible.
  const rawRemainingMs = Math.max(0, endsAtMs - effectiveServerNowMs);
  const effectiveRemainingMs = rawRemainingMs * multiplier;
  let remainingSeconds = Math.max(0, Math.ceil(effectiveRemainingMs / 1000));
  if (
    typeof maxRemainingSeconds === 'number' &&
    Number.isFinite(maxRemainingSeconds)
  ) {
    remainingSeconds = Math.min(
      remainingSeconds,
      Math.max(0, Math.floor(maxRemainingSeconds))
    );
  }
  const isExpired = remainingSeconds <= 0;

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return {
    remainingSeconds,
    isExpired,
    multiplier,
    formattedTime,
  };
}
