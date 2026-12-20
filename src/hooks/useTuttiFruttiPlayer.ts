import { useCallback, useEffect, useRef, useState } from 'react';
import type { TuttiFruttiPlayerState } from '@/types/tuttiFrutti';
import {
  isSupabaseConfigured,
  tuttiFruttiService,
  type AnswerPayload,
  type TuttiFruttiSubmitResult,
} from '@/services/supabase';
import { subscribeDemoTuttiFrutti } from '@/utils';

const DEVICE_ID_STORAGE_KEY = 'juv-scoreboard:tutti-frutti-device-id';
const PLAYER_POLL_INTERVAL_MS = 1_000;

function generateDeviceId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `dev-${crypto.randomUUID()}`;
  }
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function readOrCreateDeviceId(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return generateDeviceId();
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateDeviceId();
  }
}

export interface TuttiFruttiPlayerHookState {
  deviceId: string;
  isValid: boolean;
  invalidReason: string | null;
  error: string | null;
  isLoading: boolean;
  isSubmitting: boolean;
  playerState: TuttiFruttiPlayerState | null;
  clockOffsetMs: number;
  refresh: () => Promise<void>;
  submitAnswers: (
    answers: AnswerPayload[]
  ) => Promise<TuttiFruttiSubmitResult>;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useTuttiFruttiPlayer(
  token: string | undefined
): TuttiFruttiPlayerHookState {
  const isConfigured = isSupabaseConfigured();
  const [deviceId] = useState<string>(() => readOrCreateDeviceId());
  const [playerState, setPlayerState] =
    useState<TuttiFruttiPlayerState | null>(null);
  const [isValid, setIsValid] = useState(true);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadState = useCallback(async () => {
    if (!token) return;
    try {
      const next = await tuttiFruttiService.getPlayerState(token, deviceId);
      if (!mountedRef.current) return;
      if (!next.isValid) {
        setIsValid(false);
        setInvalidReason(next.error ?? 'Enlace no válido.');
        setPlayerState(null);
        return;
      }
      setPlayerState(next);
      setIsValid(true);
      setInvalidReason(null);
      setError(null);
      if (next.serverNow) {
        const serverMs = Date.parse(next.serverNow);
        if (Number.isFinite(serverMs)) {
          setClockOffsetMs(serverMs - Date.now());
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudo conectar con la partida. Reintentando…')
      );
    }
  }, [deviceId, token]);

  useEffect(() => {
    let cancelled = false;
    let intervalId: number | undefined;
    let unsubscribeDemo: (() => void) | undefined;

    if (!token) {
      setIsLoading(false);
      setIsValid(false);
      setInvalidReason('Enlace inválido.');
      return;
    }

    const boot = async () => {
      setIsLoading(true);
      setError(null);
      setInvalidReason(null);
      try {
        const claim = await tuttiFruttiService.claimToken(token, deviceId);
        if (cancelled) return;
        if (!claim.success) {
          setIsValid(false);
          setInvalidReason(
            claim.error ?? 'Este enlace no es válido o ya está en uso.'
          );
          setPlayerState(null);
          setIsLoading(false);
          return;
        }
        setIsValid(true);
        await loadState();
        if (cancelled) return;
        setIsLoading(false);

        if (isConfigured) {
          intervalId = window.setInterval(() => {
            void loadState();
          }, PLAYER_POLL_INTERVAL_MS);
        } else {
          unsubscribeDemo = subscribeDemoTuttiFrutti(() => {
            void loadState();
          });
          intervalId = window.setInterval(() => {
            void loadState();
          }, PLAYER_POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (cancelled) return;
        setIsLoading(false);
        setError(
          errorMessage(err, 'No se pudo conectar con la partida. Reintenta.')
        );
      }
    };

    void boot();

    return () => {
      cancelled = true;
      if (intervalId) window.clearInterval(intervalId);
      if (unsubscribeDemo) unsubscribeDemo();
    };
  }, [deviceId, isConfigured, loadState, token]);

  const refresh = useCallback(async () => {
    await loadState();
  }, [loadState]);

  const submitAnswers = useCallback(
    async (answers: AnswerPayload[]): Promise<TuttiFruttiSubmitResult> => {
      if (!token) return { success: false, error: 'Enlace inválido.' };
      if (submittingRef.current) {
        return {
          success: false,
          error: 'Ya se está enviando tu respuesta.',
        };
      }
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const result = await tuttiFruttiService.submitAnswers(
          token,
          deviceId,
          answers
        );
        if (result.success) {
          await loadState();
        }
        return result;
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudieron enviar las respuestas.'),
        };
      } finally {
        submittingRef.current = false;
        if (mountedRef.current) setIsSubmitting(false);
      }
    },
    [deviceId, loadState, token]
  );

  return {
    deviceId,
    isValid,
    invalidReason,
    error,
    isLoading,
    isSubmitting,
    playerState,
    clockOffsetMs,
    refresh,
    submitAnswers,
  };
}
