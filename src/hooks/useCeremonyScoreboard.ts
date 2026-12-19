import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  CompetitionRow,
} from '@/types/database';
import {
  competitionDataService,
  isSupabaseConfigured,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import { resolveDisplayConnectionState, type DisplayConnectionState } from '@/domain/display';
import {
  getLatestDemoCeremony,
  readDemoCeremonyStore,
  subscribeDemoCeremonyStorage,
} from '@/utils';

const DEMO_COMPETITION_ID = 'demo-competition';
const RETRY_INTERVAL_MS = 10_000;

const DEMO_COMPETITION: CompetitionRow = {
  id: DEMO_COMPETITION_ID,
  name: 'Cena de Gala Juvenil (Demo)',
  description: 'Ceremonia de premiación con publicaciones locales de demostración',
  status: 'active',
  min_groups: 6,
  max_groups: 10,
  score_epoch: 0,
  created_by: null,
  created_at: '2026-12-17T18:00:00Z',
  updated_at: '2026-12-17T20:15:00Z',
};

export interface CeremonyScoreboardState {
  competition: CompetitionRow | null;
  publication: CompetitionResultPublicationRow | null;
  results: CompetitionResultRow[];
  connectionState: DisplayConnectionState;
  realtimeStatus: RealtimeSubscriptionStatus;
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useCeremonyScoreboard(): CeremonyScoreboardState {
  const isConfigured = isSupabaseConfigured();

  const demoInitial = !isConfigured
    ? getLatestDemoCeremony(readDemoCeremonyStore())
    : { publication: null, results: [] };

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : DEMO_COMPETITION
  );
  const [publication, setPublication] =
    useState<CompetitionResultPublicationRow | null>(
      () => demoInitial.publication
    );
  const [results, setResults] = useState<CompetitionResultRow[]>(
    () => demoInitial.results
  );
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(
    () => demoInitial.publication?.published_at ?? null
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const reloadTimerRef = useRef<number | undefined>(undefined);

  const loadData = useCallback(async () => {
    if (!isConfigured) return;

    if (!hasLoadedRef.current) {
      setIsLoading(true);
    }

    try {
      const activeCompetition =
        await competitionDataService.getActiveCompetition();
      if (!mountedRef.current) return;

      setCompetition(activeCompetition);

      if (!activeCompetition) {
        hasLoadedRef.current = true;
        setPublication(null);
        setResults([]);
        setError('No hay una competencia activa para la ceremonia.');
        return;
      }

      const published = await competitionDataService.getLatestPublishedResults(
        activeCompetition.id
      );
      if (!mountedRef.current) return;

      hasLoadedRef.current = true;
      setPublication(published.publication);
      setResults(published.results);
      setError(null);
      setLastUpdatedAt(new Date().toISOString());
    } catch (err) {
      if (!mountedRef.current) return;
      hasLoadedRef.current = true;
      setError(
        getErrorMessage(err, 'No se pudieron cargar los resultados publicados.')
      );
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [isConfigured]);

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
    if (isConfigured) return;

    const applyDemoPublication = () => {
      const latest = getLatestDemoCeremony(readDemoCeremonyStore());
      setCompetition(DEMO_COMPETITION);
      setPublication(latest.publication);
      setResults(latest.results);
      setError(null);
      setIsLoading(false);
      setRealtimeStatus('DISCONNECTED');
      setLastUpdatedAt(latest.publication?.published_at ?? null);
    };

    applyDemoPublication();
    return subscribeDemoCeremonyStorage(applyDemoPublication);
  }, [isConfigured]);

  useEffect(() => {
    if (!isConfigured) return;
    void loadData();
  }, [isConfigured, loadData]);

  useEffect(() => {
    if (!isConfigured || !error) return;

    const timer = window.setInterval(() => {
      void loadData();
    }, RETRY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [error, isConfigured, loadData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      if (isConfigured) void loadData();
    };
    const handleOffline = () => setIsOnline(false);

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

    const scheduleReload = () => {
      if (!mountedRef.current) return;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        void loadData();
      }, 120);
    };

    const competitionId = competition.id;
    const { unsubscribe } = realtimeService.subscribeToCompetition(
      competitionId,
      {
        onResultChange: () => {
          scheduleReload();
        },
        onCompetitionChange: (payload) => {
          if (!mountedRef.current) return;
          if (payload.eventType === 'DELETE') {
            setCompetition(null);
            setPublication(null);
            setResults([]);
            scheduleReload();
            return;
          }
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            setCompetition(payload.new as CompetitionRow);
          }
        },
        onStatusChange: (newStatus) => {
          if (!mountedRef.current) return;
          setRealtimeStatus(newStatus);
          if (newStatus === 'SUBSCRIBED') {
            scheduleReload();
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
  }, [competition?.id, isConfigured, loadData]);

  const connectionState = resolveDisplayConnectionState({
    isConfigured,
    isOnline,
    isLoading,
    hasData: Boolean(competition),
    hasError: Boolean(error),
    realtimeStatus,
  });

  return {
    competition,
    publication,
    results,
    connectionState,
    realtimeStatus,
    isLoading,
    error,
    lastUpdatedAt,
  };
}
