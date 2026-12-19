import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CompetitionDisplayStateRow,
  CompetitionRow,
  DisplayControlStateRow,
  DisplayScene,
  DisplayTimerAction,
} from '@/types/database';
import {
  competitionDataService,
  isSupabaseConfigured,
  realtimeService,
} from '@/services/supabase';
import {
  getDisplayTimerText,
  getServerClockOffsetMs,
  resolveTimerSnapshot,
  validateTimerConfig,
  type DisplayTimerSnapshot,
} from '@/domain/display';
import {
  DEFAULT_DEMO_COMPETITION,
  getLatestDemoCeremony,
  readDemoCeremonyStore,
  readDemoDisplayState,
  readDemoScoreboardStore,
  subscribeDemoCeremonyStorage,
  subscribeDemoDisplayState,
  subscribeDemoScoreboardStorage,
  writeDemoDisplayState,
  type DemoDisplayState,
} from '@/utils';

export interface DisplayControlActionResult {
  success: boolean;
  error?: string;
}

export interface DisplayControlState {
  competition: CompetitionRow | null;
  displayState: DisplayControlStateRow | null;
  latestPublicationId: string | null;
  latestPublicationNumber: number | null;
  hasCeremonyPublication: boolean;
  timerSnapshot: DisplayTimerSnapshot;
  timerText: string;
  timerVisible: boolean;
  isLoading: boolean;
  isActing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setScene: (
    scene: DisplayScene,
    publicationId?: string | null
  ) => Promise<DisplayControlActionResult>;
  startTimer: (
    minutes: string | number,
    seconds: string | number
  ) => Promise<DisplayControlActionResult>;
  pauseTimer: () => Promise<DisplayControlActionResult>;
  resumeTimer: () => Promise<DisplayControlActionResult>;
  stopTimer: () => Promise<DisplayControlActionResult>;
  addThirtySeconds: () => Promise<DisplayControlActionResult>;
}

const DEMO_COMPETITION_ID = DEFAULT_DEMO_COMPETITION.id;
const MAX_TIMER_MINUTES = 999;
const MAX_TIMER_SECONDS = 59;
// Polling de respaldo para competition_display_state por si Realtime no propaga.
const DISPLAY_STATE_POLL_INTERVAL_MS = 2_000;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function demoDisplayStateToControl(
  state: DemoDisplayState,
  serverNow: string
): DisplayControlStateRow {
  return {
    competition_id: state.competition_id,
    scene: state.scene,
    ceremony_publication_id: state.ceremony_publication_id,
    timer_status: state.timer_status,
    timer_duration_seconds: state.timer_duration_seconds,
    timer_remaining_seconds: state.timer_remaining_seconds,
    timer_ends_at: state.timer_ends_at,
    timer_show_minutes: state.timer_show_minutes,
    timer_sequence: state.timer_sequence,
    timer_last_action: state.timer_last_action,
    updated_at: state.updated_at,
    server_now: serverNow,
  };
}

function getDemoLatestPublication(): {
  id: string | null;
  number: number | null;
} {
  const latest = getLatestDemoCeremony(readDemoCeremonyStore()).publication;
  return { id: latest?.id ?? null, number: latest?.publication_number ?? null };
}

function buildDemoActionState(
  base: DemoDisplayState,
  patch: Partial<DemoDisplayState>
): DemoDisplayState {
  return {
    ...base,
    ...patch,
    competition_id: DEMO_COMPETITION_ID,
    updated_at: new Date().toISOString(),
  };
}

function getEffectiveDemoRemaining(state: DisplayControlStateRow): number {
  const snapshot = resolveTimerSnapshot(state, 0, Date.now());
  return snapshot.remainingSeconds;
}

export function useDisplayControl(): DisplayControlState {
  const isConfigured = isSupabaseConfigured();

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : readDemoScoreboardStore().competition
  );
  const [displayState, setDisplayState] =
    useState<DisplayControlStateRow | null>(() =>
      isConfigured
        ? null
        : demoDisplayStateToControl(
            readDemoDisplayState(),
            new Date().toISOString()
          )
    );
  const [latestPublication, setLatestPublication] = useState<{
    id: string | null;
    number: number | null;
  }>(() =>
    isConfigured
      ? { id: null, number: null }
      : getDemoLatestPublication()
  );
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [isActing, setIsActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);

  const mountedRef = useRef(true);
  const pendingRef = useRef(false);
  const reloadTimerRef = useRef<number | undefined>(undefined);
  const displayStateRef = useRef(displayState);
  const competitionRef = useRef(competition);
  displayStateRef.current = displayState;
  competitionRef.current = competition;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, []);

  const loadControlState = useCallback(
    async (competitionId: string) => {
      if (!isConfigured) return;
      const { data, error: loadError } =
        await competitionDataService.getDisplayControlState(competitionId);
      if (!mountedRef.current) return;
      if (loadError) {
        setError(loadError.message);
        return;
      }
      const serverNow = data?.server_now ?? new Date().toISOString();
      setClockOffsetMs(getServerClockOffsetMs(serverNow, Date.now()));
      setDisplayState(
        data ?? {
          competition_id: competitionId,
          scene: 'scoreboard',
          ceremony_publication_id: null,
          timer_status: 'stopped',
          timer_duration_seconds: 0,
          timer_remaining_seconds: 0,
          timer_ends_at: null,
          timer_show_minutes: false,
          timer_sequence: 0,
          timer_last_action: null,
          updated_at: serverNow,
          server_now: serverNow,
        }
      );
      setNowMs(Date.now());
    },
    [isConfigured]
  );

  const loadLatestPublication = useCallback(
    async (competitionId: string) => {
      if (!isConfigured) return;
      const { publication } =
        await competitionDataService.getLatestPublishedResults(competitionId);
      if (!mountedRef.current) return;
      setLatestPublication({
        id: publication?.id ?? null,
        number: publication?.publication_number ?? null,
      });
    },
    [isConfigured]
  );

  const loadAll = useCallback(async () => {
    if (!isConfigured) return;
    if (!pendingRef.current) setIsLoading(true);
    try {
      const active = await competitionDataService.getActiveCompetition();
      if (!mountedRef.current) return;
      setCompetition(active);
      if (!active) {
        setDisplayState(null);
        setLatestPublication({ id: null, number: null });
        setError('No hay una competencia activa para controlar.');
        return;
      }
      await Promise.all([
        loadControlState(active.id),
        loadLatestPublication(active.id),
      ]);
      if (!mountedRef.current) return;
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudo cargar el estado de proyección.')
      );
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [isConfigured, loadControlState, loadLatestPublication]);

  const refresh = useCallback(async () => {
    if (!isConfigured) {
      const state = readDemoDisplayState();
      setCompetition(readDemoScoreboardStore().competition);
      setDisplayState(
        demoDisplayStateToControl(state, new Date().toISOString())
      );
      setLatestPublication(getDemoLatestPublication());
      return;
    }
    await loadAll();
  }, [isConfigured, loadAll]);

  useEffect(() => {
    if (isConfigured) {
      void loadAll();
      return;
    }

    const syncDemo = () => {
      const store = readDemoScoreboardStore();
      const state = readDemoDisplayState();
      setCompetition(store.competition);
      setDisplayState(
        demoDisplayStateToControl(state, new Date().toISOString())
      );
      setLatestPublication(getDemoLatestPublication());
      setIsLoading(false);
    };

    syncDemo();
    const unsubscribers = [
      subscribeDemoDisplayState(syncDemo),
      subscribeDemoCeremonyStorage(syncDemo),
      subscribeDemoScoreboardStorage(syncDemo),
    ];
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [isConfigured, loadAll]);

  useEffect(() => {
    if (!isConfigured || !competition?.id) return;

    const competitionId = competition.id;
    const schedule = (loader: () => Promise<void>) => {
      if (!mountedRef.current) return;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        void loader().catch(() => {});
      }, 120);
    };

    const { unsubscribe } = realtimeService.subscribeToCompetition(
      competitionId,
      {
        onDisplayStateChange: () => schedule(() => loadControlState(competitionId)),
        onPublicationChange: () =>
          schedule(() => loadLatestPublication(competitionId)),
        onResultChange: () =>
          schedule(() => loadLatestPublication(competitionId)),
        onStatusChange: (status) => {
          if (!mountedRef.current) return;
          if (status === 'SUBSCRIBED') {
            void loadControlState(competitionId).catch(() => {});
            void loadLatestPublication(competitionId).catch(() => {});
          }
        },
      }
    );

    return () => {
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
      void unsubscribe();
    };
  }, [
    competition?.id,
    isConfigured,
    loadControlState,
    loadLatestPublication,
  ]);

  // Polling de respaldo para el estado de proyección (contador, escena, ceremonia)
  useEffect(() => {
    if (!isConfigured || !competition?.id) return;

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      await loadControlState(competition.id);
      if (!cancelled) {
        setTimeout(poll, DISPLAY_STATE_POLL_INTERVAL_MS);
      }
    };

    poll();
    return () => {
      cancelled = true;
    };
  }, [isConfigured, competition?.id, loadControlState]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, []);

  const timerSnapshot = useMemo<DisplayTimerSnapshot>(() => {
    if (!displayState) {
      return {
        status: 'stopped',
        remainingSeconds: 0,
        showMinutes: false,
        durationSeconds: 0,
        sequence: 0,
        lastAction: null,
      };
    }
    const base = isConfigured ? clockOffsetMs : 0;
    return resolveTimerSnapshot(displayState, base, nowMs);
  }, [clockOffsetMs, displayState, isConfigured, nowMs]);

  const setScene = useCallback<
    DisplayControlState['setScene']
  >(
    async (scene, publicationId) => {
      if (pendingRef.current) {
        return { success: false, error: 'Ya hay una acción en curso.' };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      let resolvedPublicationId = publicationId ?? null;
      if (scene === 'ceremony' && !resolvedPublicationId) {
        resolvedPublicationId = latestPublication.id;
      }
      if (scene === 'ceremony' && !resolvedPublicationId) {
        return {
          success: false,
          error: 'Publica resultados antes de presentar la ceremonia.',
        };
      }

      pendingRef.current = true;
      setIsActing(true);
      try {
        if (!isConfigured) {
          const current = readDemoDisplayState();
          writeDemoDisplayState(
            buildDemoActionState(current, {
              scene,
              ceremony_publication_id:
                scene === 'ceremony' ? resolvedPublicationId : null,
            })
          );
          return { success: true };
        }

        const { error: actionError } =
          await competitionDataService.setDisplayScene({
            competitionId: activeCompetition.id,
            scene,
            publicationId:
              scene === 'ceremony' ? resolvedPublicationId : null,
          });
        if (actionError) return { success: false, error: actionError.message };
        await loadControlState(activeCompetition.id);
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo cambiar la escena de proyección.'),
        };
      } finally {
        pendingRef.current = false;
        if (mountedRef.current) setIsActing(false);
      }
    },
    [isConfigured, latestPublication.id, loadControlState]
  );

  const runDemoTimerAction = useCallback(
    (
      action: DisplayTimerAction,
      config?: { minutes: number; seconds: number }
    ): DisplayControlActionResult => {
      const current = readDemoDisplayState();
      const currentRow = demoDisplayStateToControl(
        current,
        new Date().toISOString()
      );
      const effectiveRemaining = getEffectiveDemoRemaining(currentRow);
      const now = new Date();
      const nowIso = now.toISOString();

      if (action === 'start') {
        if (!config) return { success: false, error: 'Configuración inválida.' };
        const total = config.minutes * 60 + config.seconds;
        writeDemoDisplayState(
          buildDemoActionState(current, {
            timer_status: 'running',
            timer_duration_seconds: total,
            timer_remaining_seconds: total,
            timer_ends_at: new Date(now.getTime() + total * 1000).toISOString(),
            timer_show_minutes: config.minutes > 0,
            timer_sequence: current.timer_sequence + 1,
            timer_last_action: 'start',
          })
        );
        return { success: true };
      }

      if (action === 'pause') {
        if (current.timer_status !== 'running' || effectiveRemaining <= 0) {
          return {
            success: false,
            error: 'El contador no está en marcha o ya expiró.',
          };
        }
        writeDemoDisplayState(
          buildDemoActionState(current, {
            timer_status: 'paused',
            timer_remaining_seconds: effectiveRemaining,
            timer_ends_at: null,
            timer_sequence: current.timer_sequence + 1,
            timer_last_action: 'pause',
          })
        );
        return { success: true };
      }

      if (action === 'resume') {
        if (current.timer_status !== 'paused' || effectiveRemaining <= 0) {
          return {
            success: false,
            error: 'El contador no está pausado o ya expiró.',
          };
        }
        writeDemoDisplayState(
          buildDemoActionState(current, {
            timer_status: 'running',
            timer_ends_at: new Date(
              now.getTime() + effectiveRemaining * 1000
            ).toISOString(),
            timer_sequence: current.timer_sequence + 1,
            timer_last_action: 'resume',
          })
        );
        return { success: true };
      }

      if (action === 'stop') {
        writeDemoDisplayState(
          buildDemoActionState(current, {
            timer_status: 'stopped',
            timer_remaining_seconds: 0,
            timer_ends_at: null,
            timer_sequence: current.timer_sequence + 1,
            timer_last_action: 'stop',
          })
        );
        return { success: true };
      }

      if (action === 'add_30') {
        if (
          !['running', 'paused'].includes(current.timer_status) ||
          effectiveRemaining <= 0
        ) {
          return {
            success: false,
            error: 'El contador no está activo o ya expiró.',
          };
        }
        const newRemaining = effectiveRemaining + 30;
        const paused = current.timer_status === 'paused';
        writeDemoDisplayState(
          buildDemoActionState(current, {
            timer_duration_seconds: current.timer_duration_seconds + 30,
            timer_remaining_seconds: newRemaining,
            timer_ends_at: paused
              ? null
              : new Date(now.getTime() + newRemaining * 1000).toISOString(),
            timer_sequence: current.timer_sequence + 1,
            timer_last_action: 'add_30',
            updated_at: nowIso,
          })
        );
        return { success: true };
      }

      return { success: false, error: 'Acción de contador no soportada.' };
    },
    []
  );

  const runTimerAction = useCallback<
    (
      action: DisplayTimerAction,
      config?: { minutes: number; seconds: number }
    ) => Promise<DisplayControlActionResult>
  >(
    async (action, config) => {
      if (pendingRef.current) {
        return { success: false, error: 'Ya hay una acción en curso.' };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      pendingRef.current = true;
      setIsActing(true);
      try {
        if (!isConfigured) {
          const result = runDemoTimerAction(action, config);
          return result;
        }

        const { error: actionError } =
          await competitionDataService.timerAction({
            competitionId: activeCompetition.id,
            action,
            minutes: config?.minutes ?? null,
            seconds: config?.seconds ?? null,
          });

        if (actionError) return { success: false, error: actionError.message };
        await loadControlState(activeCompetition.id);
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo actualizar el contador.'),
        };
      } finally {
        pendingRef.current = false;
        if (mountedRef.current) setIsActing(false);
      }
    },
    [isConfigured, loadControlState, runDemoTimerAction]
  );

  const startTimer = useCallback<
    DisplayControlState['startTimer']
  >(
    async (minutes, seconds) => {
      const validation = validateTimerConfig(minutes, seconds);
      if (!validation.valid) {
        return { success: false, error: validation.error };
      }
      return runTimerAction('start', {
        minutes: validation.minutes,
        seconds: validation.seconds,
      });
    },
    [runTimerAction]
  );

  const pauseTimer = useCallback(
    () => runTimerAction('pause'),
    [runTimerAction]
  );
  const resumeTimer = useCallback(
    () => runTimerAction('resume'),
    [runTimerAction]
  );
  const stopTimer = useCallback(() => runTimerAction('stop'), [runTimerAction]);
  const addThirtySeconds = useCallback(
    () => runTimerAction('add_30'),
    [runTimerAction]
  );

  const timerVisible = timerSnapshot.status !== 'stopped';
  const timerText = getDisplayTimerText(timerSnapshot);

  return {
    competition,
    displayState,
    latestPublicationId: latestPublication.id,
    latestPublicationNumber: latestPublication.number,
    hasCeremonyPublication: Boolean(latestPublication.id),
    timerSnapshot,
    timerText,
    timerVisible,
    isLoading,
    isActing,
    error,
    refresh,
    setScene,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    addThirtySeconds,
  };
}

export { MAX_TIMER_MINUTES, MAX_TIMER_SECONDS };

export type {
  CompetitionDisplayStateRow,
};
