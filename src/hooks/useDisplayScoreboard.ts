import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  CompetitionRow,
  DisplayControlStateRow,
  GroupRow,
  ScoreMovementRow,
} from '@/types/database';
import {
  competitionDataService,
  isSupabaseConfigured,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import {
  applyGroupRealtimeChange,
  applyMovementRealtimeChange,
  getServerClockOffsetMs,
  resolveDisplayConnectionState,
  sortGroupsForDisplay,
  sortMovementsByRecent,
  type DisplayConnectionState,
  type GroupRealtimeChange,
  type MovementRealtimeChange,
} from '@/domain/display';
import {
  offlineRepository,
  projectScoreboard,
} from '@/services/offline';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import {
  DEMO_COMPETITION_ID,
  getLatestDemoCeremony,
  readDemoCeremonyStore,
  readDemoDisplayState,
  readDemoScoreboardStore,
  subscribeDemoCeremonyStorage,
  subscribeDemoDisplayState,
  subscribeDemoScoreboardStorage,
  type DemoDisplayState,
} from '@/utils';

const DISPLAY_RETRY_MS = 10_000;
const REALTIME_RELOAD_DEBOUNCE_MS = 120;
// Polling de respaldo para competition_display_state (escena, contador, ceremonia)
// por si Realtime no propaga la tabla nueva o hay desconexiones intermitentes.
const DISPLAY_STATE_POLL_INTERVAL_MS = 2_000;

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

export interface DisplayScoreboardState {
  competition: CompetitionRow | null;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  publication: CompetitionResultPublicationRow | null;
  results: CompetitionResultRow[];
  displayState: DisplayControlStateRow | null;
  clockOffsetMs: number;
  connectionState: DisplayConnectionState;
  realtimeStatus: RealtimeSubscriptionStatus;
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useDisplayScoreboard(): DisplayScoreboardState {
  const isConfigured = isSupabaseConfigured();
  const { syncState } = useOfflineSync();
  const demoInitial = !isConfigured
    ? {
        store: readDemoScoreboardStore(),
        ceremony: getLatestDemoCeremony(readDemoCeremonyStore()),
        display: readDemoDisplayState(),
      }
    : null;

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    demoInitial ? demoInitial.store.competition : null
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    demoInitial ? sortGroupsForDisplay(demoInitial.store.groups) : []
  );
  const [movements, setMovements] = useState<ScoreMovementRow[]>(() =>
    demoInitial
      ? sortMovementsByRecent(
          demoInitial.store.movements,
          Number.MAX_SAFE_INTEGER
        )
      : []
  );
  const [publication, setPublication] =
    useState<CompetitionResultPublicationRow | null>(
      () => demoInitial?.ceremony.publication ?? null
    );
  const [results, setResults] = useState<CompetitionResultRow[]>(
    () => demoInitial?.ceremony.results ?? []
  );
  const [displayState, setDisplayState] =
    useState<DisplayControlStateRow | null>(() =>
      demoInitial
        ? demoDisplayStateToControl(
            demoInitial.display,
            new Date().toISOString()
          )
        : null
    );
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(() =>
    demoInitial ? demoInitial.store.competition.updated_at : null
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const syncOperationsRef = useRef(syncState.operations);
  syncOperationsRef.current = syncState.operations;
  const reloadTimerRef = useRef<number | undefined>(undefined);
  const competitionIdRef = useRef<string | null>(null);
  competitionIdRef.current = competition?.id ?? null;

  const loadControlState = useCallback(
    async (competitionId: string) => {
      if (!isConfigured) return;
      const { data } = await competitionDataService.getDisplayControlState(
        competitionId
      );
      if (!mountedRef.current) return;
      const nowIso = new Date().toISOString();
      if (data) {
        setDisplayState({
          ...data,
          server_now: data.server_now ?? nowIso,
        });
        setClockOffsetMs(
          getServerClockOffsetMs(data.server_now ?? nowIso, Date.now())
        );
      } else {
        setDisplayState(null);
      }
    },
    [isConfigured]
  );

  const loadCeremony = useCallback(
    async (competitionId: string) => {
      if (!isConfigured) return;
      const latest =
        await competitionDataService.getLatestPublishedResults(competitionId);
      if (!mountedRef.current) return;
      setPublication(latest.publication);
      setResults(latest.results);
    },
    [isConfigured]
  );

  const applyOfflineSnapshot = useCallback(async (): Promise<boolean> => {
    try {
      const cached = await offlineRepository.getLatestSnapshot();
      if (!mountedRef.current || !cached) return false;
      const projected = projectScoreboard(cached, syncOperationsRef.current);
      hasLoadedRef.current = true;
      setCompetition(projected.competition);
      setGroups(sortGroupsForDisplay(projected.groups));
      setMovements(
        sortMovementsByRecent(
          projected.movements,
          Number.MAX_SAFE_INTEGER
        )
      );
      setError(
        'Sin conexión con Supabase. Se muestran los últimos datos sincronizados en este dispositivo.'
      );
      setLastUpdatedAt(cached.fetchedAt);
      return true;
    } catch {
      return false;
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!isConfigured) return;

    if (!hasLoadedRef.current) {
      setIsLoading(true);
    }

    const browserOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    if (browserOffline) {
      const restored = await applyOfflineSnapshot();
      if (!restored && mountedRef.current) {
        hasLoadedRef.current = true;
        setError(
          'Sin conexión y sin datos sincronizados en este dispositivo. Conéctate una vez para habilitar el modo offline.'
        );
      }
      if (mountedRef.current) setIsLoading(false);
      return;
    }

    try {
      const activeCompetition =
        await competitionDataService.getActiveCompetition();
      if (!mountedRef.current) return;

      if (!activeCompetition) {
        hasLoadedRef.current = true;
        setCompetition(null);
        setGroups([]);
        setMovements([]);
        setPublication(null);
        setResults([]);
        setDisplayState(null);
        setError('No hay una competencia activa para proyectar.');
        return;
      }

      const [loadedGroups, loadedMovements] = await Promise.all([
        competitionDataService.getGroups(activeCompetition.id),
        competitionDataService.getAllScoreMovements(activeCompetition.id),
      ]);

      if (!mountedRef.current) return;

      hasLoadedRef.current = true;
      setCompetition(activeCompetition);
      setGroups(sortGroupsForDisplay(loadedGroups));
      setMovements(
        sortMovementsByRecent(loadedMovements, Number.MAX_SAFE_INTEGER)
      );
      setError(null);
      setLastUpdatedAt(new Date().toISOString());

      await Promise.all([
        loadCeremony(activeCompetition.id),
        loadControlState(activeCompetition.id),
      ]);
      if (!mountedRef.current) return;
      setLastUpdatedAt(new Date().toISOString());
    } catch (err) {
      if (!mountedRef.current) return;
      const restored = await applyOfflineSnapshot();
      if (!restored) {
        hasLoadedRef.current = true;
        setError(
          errorMessage(err, 'No se pudieron cargar los datos de proyección.')
        );
      } else {
        hasLoadedRef.current = true;
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    applyOfflineSnapshot,
    isConfigured,
    loadCeremony,
    loadControlState,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isConfigured) {
      void loadData();
      return;
    }

    const syncDemo = () => {
      const store = readDemoScoreboardStore();
      const ceremony = getLatestDemoCeremony(readDemoCeremonyStore());
      const display = readDemoDisplayState();
      if (!mountedRef.current) return;
      setCompetition(store.competition);
      setGroups(sortGroupsForDisplay(store.groups));
      setMovements(
        sortMovementsByRecent(store.movements, Number.MAX_SAFE_INTEGER)
      );
      setPublication(ceremony.publication);
      setResults(ceremony.results);
      setDisplayState(
        demoDisplayStateToControl(display, new Date().toISOString())
      );
      setClockOffsetMs(0);
      setError(null);
      setIsLoading(false);
      setRealtimeStatus('DISCONNECTED');
      setLastUpdatedAt(new Date().toISOString());
    };

    syncDemo();
    const unsubscribers = [
      subscribeDemoScoreboardStorage(syncDemo),
      subscribeDemoCeremonyStorage(syncDemo),
      subscribeDemoDisplayState(syncDemo),
    ];
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [isConfigured, loadData]);

  useEffect(() => {
    if (!isConfigured || !error) return;

    const timer = window.setInterval(() => {
      void loadData();
    }, DISPLAY_RETRY_MS);

    return () => window.clearInterval(timer);
  }, [error, isConfigured, loadData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      if (isConfigured) void loadData();
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (isConfigured && !hasLoadedRef.current) void loadData();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isConfigured, loadData]);

  useEffect(() => {
    if (!isConfigured || !competition?.id) {
      setRealtimeStatus('DISCONNECTED');
      return;
    }

    const competitionId = competition.id;
    const schedule = (loader: () => Promise<void>) => {
      if (!mountedRef.current) return;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        void loader().catch(() => {});
      }, REALTIME_RELOAD_DEBOUNCE_MS);
    };

    const { unsubscribe } = realtimeService.subscribeToCompetition(
      competitionId,
      {
        onGroupChange: (payload) => {
          if (!mountedRef.current) return;
          setGroups((previous) =>
            applyGroupRealtimeChange(
              previous,
              payload as unknown as GroupRealtimeChange
            )
          );
          setLastUpdatedAt(new Date().toISOString());
        },
        onMovementChange: (payload) => {
          if (!mountedRef.current) return;
          setMovements((previous) =>
            applyMovementRealtimeChange(
              previous,
              payload as unknown as MovementRealtimeChange,
              Number.MAX_SAFE_INTEGER
            )
          );
          setLastUpdatedAt(new Date().toISOString());
        },
        onCompetitionChange: (payload) => {
          if (!mountedRef.current) return;

          if (payload.eventType === 'DELETE') {
            setCompetition(null);
            setGroups([]);
            setMovements([]);
            void loadData();
            return;
          }

          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const updated = payload.new as CompetitionRow;
            const epochChanged =
              (competition?.score_epoch ?? 0) !==
              (updated.score_epoch ?? 0);
            setCompetition(updated);
            setLastUpdatedAt(new Date().toISOString());
            if (epochChanged) {
              schedule(() => loadData());
            }
          }
        },
        onResultChange: () => {
          schedule(() => loadCeremony(competitionId));
        },
        onPublicationChange: () => {
          schedule(() => loadCeremony(competitionId));
        },
        onDisplayStateChange: () => {
          schedule(() => loadControlState(competitionId));
        },
        onStatusChange: (newStatus) => {
          if (!mountedRef.current) return;
          setRealtimeStatus(newStatus);

          // Al recuperar la conexión, resincroniza para no perder eventos intermedios.
          if (newStatus === 'SUBSCRIBED') {
            void loadData();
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
    competition?.score_epoch,
    isConfigured,
    loadCeremony,
    loadControlState,
    loadData,
  ]);

  // Polling de respaldo para el estado de proyección (contador, escena, ceremonia)
  // por si Realtime no entrega cambios en competition_display_state.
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

  const hasData = Boolean(competition) || groups.length > 0;
  const connectionState = resolveDisplayConnectionState({
    isConfigured,
    isOnline,
    isLoading,
    hasData,
    hasError: Boolean(error),
    realtimeStatus,
  });

  return {
    competition,
    groups,
    movements,
    publication,
    results,
    displayState,
    clockOffsetMs,
    connectionState,
    realtimeStatus,
    isLoading,
    error,
    lastUpdatedAt,
  };
}

export { DEMO_COMPETITION_ID };
