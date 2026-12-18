import { useEffect, useState, useCallback, useRef } from 'react';
import type { GroupRow, ScoreMovementRow, CompetitionRow, CompetitionResultRow } from '@/types/database';
import {
  realtimeService,
  competitionDataService,
  isSupabaseConfigured,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';

export interface UseRealtimeScoreboardOptions {
  competitionId?: string;
  autoFetchInitialData?: boolean;
}

export interface UseRealtimeScoreboardReturn {
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  competition: CompetitionRow | null;
  results: CompetitionResultRow[];
  status: RealtimeSubscriptionStatus;
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useRealtimeScoreboard(options: UseRealtimeScoreboardOptions = {}): UseRealtimeScoreboardReturn {
  const { competitionId, autoFetchInitialData = true } = options;

  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [movements, setMovements] = useState<ScoreMovementRow[]>([]);
  const [competition, setCompetition] = useState<CompetitionRow | null>(null);
  const [results, setResults] = useState<CompetitionResultRow[]>([]);
  const [status, setStatus] = useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(competitionId && autoFetchInitialData));
  const [error, setError] = useState<string | null>(null);

  const activeCompetitionIdRef = useRef<string | undefined>(competitionId);
  activeCompetitionIdRef.current = competitionId;

  const fetchData = useCallback(async (compId: string) => {
    if (!isSupabaseConfigured()) return;
    try {
      setIsLoading(true);
      setError(null);

      const [loadedGroups, loadedMovements, loadedResults] = await Promise.all([
        competitionDataService.getGroups(compId),
        competitionDataService.getScoreMovements(compId, 50),
        competitionDataService.getCompetitionResults(compId),
      ]);

      if (activeCompetitionIdRef.current === compId) {
        setGroups(loadedGroups);
        setMovements(loadedMovements);
        setResults(loadedResults);
      }
    } catch (err) {
      if (activeCompetitionIdRef.current === compId) {
        setError(err instanceof Error ? err.message : 'Error al cargar datos en tiempo real');
      }
    } finally {
      if (activeCompetitionIdRef.current === compId) {
        setIsLoading(false);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    if (competitionId) {
      await fetchData(competitionId);
    }
  }, [competitionId, fetchData]);

  useEffect(() => {
    if (!competitionId || !isSupabaseConfigured()) {
      setStatus('DISCONNECTED');
      setIsLoading(false);
      return;
    }

    if (autoFetchInitialData) {
      void fetchData(competitionId);
    }

    // Configurar canal de suscripción Realtime en Supabase
    const { unsubscribe } = realtimeService.subscribeToCompetition(competitionId, {
      onGroupChange: (payload) => {
        if (payload.eventType === 'INSERT') {
          const newGroup = payload.new as GroupRow;
          setGroups((prev) => [...prev.filter((g) => g.id !== newGroup.id), newGroup]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as GroupRow;
          setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
        } else if (payload.eventType === 'DELETE') {
          const deleted = payload.old as Partial<GroupRow>;
          setGroups((prev) => prev.filter((g) => g.id !== deleted.id));
        }
      },

      onMovementChange: (payload) => {
        if (payload.eventType === 'INSERT') {
          const newMovement = payload.new as ScoreMovementRow;
          setMovements((prev) => [newMovement, ...prev.filter((m) => m.id !== newMovement.id)]);
        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as ScoreMovementRow;
          setMovements((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
      },

      onCompetitionChange: (payload) => {
        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          setCompetition(payload.new as CompetitionRow);
        }
      },

      onResultChange: (payload) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const updated = payload.new as CompetitionResultRow;
          setResults((prev) => [...prev.filter((r) => r.id !== updated.id), updated]);
        }
      },

      onStatusChange: (newStatus) => {
        setStatus(newStatus);
      },
    });

    return () => {
      void unsubscribe();
    };
  }, [competitionId, autoFetchInitialData, fetchData]);

  return {
    groups,
    movements,
    competition,
    results,
    status,
    isConnected: status === 'SUBSCRIBED',
    isLoading,
    error,
    refresh,
  };
}
