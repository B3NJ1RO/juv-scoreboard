import { useCallback, useEffect, useRef, useState } from 'react';
import type { TuttiFruttiDisplayState } from '@/types/tuttiFrutti';
import {
  competitionDataService,
  isSupabaseConfigured,
  tuttiFruttiService,
} from '@/services/supabase';
import {
  readDemoScoreboardStore,
  subscribeDemoScoreboardStorage,
  subscribeDemoTuttiFrutti,
} from '@/utils';

const DISPLAY_POLL_INTERVAL_MS = 750;

export interface TuttiFruttiDisplayHookState {
  displayState: TuttiFruttiDisplayState | null;
  isLoading: boolean;
  error: string | null;
  clockOffsetMs: number;
  refresh: () => Promise<void>;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/**
 * Estado público de la escena Tutti Frutti para `/display`.
 * Polling frecuente en Supabase y suscripción local en modo demo.
 */
export function useTuttiFruttiDisplay(
  enabled = true
): TuttiFruttiDisplayHookState {
  const isConfigured = isSupabaseConfigured();
  const [displayState, setDisplayState] =
    useState<TuttiFruttiDisplayState | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const mountedRef = useRef(true);
  const competitionIdRef = useRef<string | null>(null);
  const pollingRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollingRef.current) window.clearInterval(pollingRef.current);
    };
  }, []);

  const loadState = useCallback(async (competitionId?: string) => {
    try {
      let targetId = competitionId ?? competitionIdRef.current;
      if (!targetId && isConfigured) {
        const active = await competitionDataService.getActiveCompetition();
        if (!mountedRef.current) return;
        if (!active) {
          setDisplayState(null);
          setError('No hay una competencia activa para proyectar.');
          return;
        }
        targetId = active.id;
        competitionIdRef.current = active.id;
      }
      if (!targetId) {
        const store = readDemoScoreboardStore();
        targetId = store.competition.id;
        competitionIdRef.current = targetId;
      }
      const next = await tuttiFruttiService.getDisplayState(targetId);
      if (!mountedRef.current) return;
      setDisplayState(next);
      setError(null);
      const serverMs = Date.parse(next.serverNow);
      if (Number.isFinite(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudo cargar la escena Tutti Frutti.')
      );
    }
  }, [isConfigured]);

  const refresh = useCallback(async () => {
    await loadState();
  }, [loadState]);

  useEffect(() => {
    if (!enabled) {
      if (pollingRef.current) window.clearInterval(pollingRef.current);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    const boot = async () => {
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          competitionIdRef.current = store.competition.id;
        }
        await loadState();
        if (cancelled) return;
        setIsLoading(false);
        if (isConfigured) {
          pollingRef.current = window.setInterval(() => {
            void loadState();
          }, DISPLAY_POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (cancelled) return;
        setIsLoading(false);
        setError(
          errorMessage(err, 'No se pudo cargar la escena Tutti Frutti.')
        );
      }
    };

    void boot();

    const unsubscribers: Array<() => void> = [];
    if (!isConfigured) {
      unsubscribers.push(
        subscribeDemoTuttiFrutti(() => {
          void loadState();
        }),
        subscribeDemoScoreboardStorage(() => {
          const store = readDemoScoreboardStore();
          competitionIdRef.current = store.competition.id;
          void loadState(store.competition.id);
        })
      );
    }

    return () => {
      cancelled = true;
      if (pollingRef.current) window.clearInterval(pollingRef.current);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [enabled, isConfigured, loadState]);

  return { displayState, isLoading, error, clockOffsetMs, refresh };
}
