export interface TuttiTimerSnapshot {
  remainingSeconds: number;
  isExpired: boolean;
  multiplier: number;
  formattedTime: string; // "MM:SS" o "SS"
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
 * Al recibir un envío, el tiempo restante se divide exactamente entre 2.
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
  clientNowMs = Date.now()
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
  const diffMs = endsAtMs - effectiveServerNowMs;
  const remainingSeconds = Math.max(0, Math.ceil(diffMs / 1000));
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
