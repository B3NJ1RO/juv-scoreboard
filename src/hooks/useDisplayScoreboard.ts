import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompetitionRow, GroupRow, ScoreMovementRow } from '@/types/database';
import {
  competitionDataService,
  isSupabaseConfigured,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import {
  DISPLAY_MOVEMENT_LIMIT,
  applyGroupRealtimeChange,
  applyMovementRealtimeChange,
  resolveDisplayConnectionState,
  sortGroupsForDisplay,
  sortMovementsByRecent,
  type DisplayConnectionState,
  type GroupRealtimeChange,
  type MovementRealtimeChange,
} from '@/domain/display';
import { MOCK_GROUPS, MOCK_HISTORY } from '@/utils/mockData';

const DEMO_COMPETITION_ID = 'display-demo-competition';
const DISPLAY_RETRY_MS = 10_000;

const DEMO_COMPETITION: CompetitionRow = {
  id: DEMO_COMPETITION_ID,
  name: 'Cena de Gala Juvenil (Demo)',
  description: 'Proyección con datos locales de demostración',
  status: 'active',
  min_groups: 6,
  max_groups: 10,
  created_by: null,
  created_at: '2026-12-17T18:00:00Z',
  updated_at: '2026-12-17T20:15:00Z',
};

const DEMO_GROUPS: GroupRow[] = MOCK_GROUPS.map((group, index) => ({
  id: group.id,
  competition_id: DEMO_COMPETITION_ID,
  name: group.name,
  color: group.color,
  is_active: group.isActive,
  display_order: group.order ?? index + 1,
  score: group.score,
  created_at: group.createdAt ?? '2026-12-17T18:00:00Z',
  updated_at: group.updatedAt ?? '2026-12-17T18:00:00Z',
}));

const DEMO_MOVEMENTS: ScoreMovementRow[] = MOCK_HISTORY.map((movement) => ({
  id: movement.id,
  competition_id: DEMO_COMPETITION_ID,
  group_id: movement.groupId,
  points: movement.points,
  operation_type: movement.operationType,
  reason: movement.reason ?? null,
  created_by: movement.responsibleUser,
  undone: movement.undone,
  undone_at: movement.undoneAt ?? null,
  undone_by: movement.undoneBy ?? null,
  related_movement_id: movement.relatedMovementId ?? null,
  created_at: movement.timestamp,
}));

export interface DisplayScoreboardState {
  competition: CompetitionRow | null;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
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

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : DEMO_COMPETITION
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    isConfigured ? [] : sortGroupsForDisplay(DEMO_GROUPS)
  );
  const [movements, setMovements] = useState<ScoreMovementRow[]>(() =>
    isConfigured
      ? []
      : sortMovementsByRecent(DEMO_MOVEMENTS, DISPLAY_MOVEMENT_LIMIT)
  );
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(() =>
    isConfigured ? null : DEMO_COMPETITION.updated_at
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!isConfigured) return;

    if (!hasLoadedRef.current) {
      setIsLoading(true);
    }

    try {
      const activeCompetition = await competitionDataService.getActiveCompetition();
      if (!mountedRef.current) return;

      if (!activeCompetition) {
        hasLoadedRef.current = true;
        setCompetition(null);
        setGroups([]);
        setMovements([]);
        setError('No hay una competencia activa para proyectar.');
        return;
      }

      const [loadedGroups, loadedMovements] = await Promise.all([
        competitionDataService.getGroups(activeCompetition.id),
        competitionDataService.getScoreMovements(
          activeCompetition.id,
          DISPLAY_MOVEMENT_LIMIT
        ),
      ]);

      if (!mountedRef.current) return;

      hasLoadedRef.current = true;
      setCompetition(activeCompetition);
      setGroups(sortGroupsForDisplay(loadedGroups));
      setMovements(
        sortMovementsByRecent(loadedMovements, DISPLAY_MOVEMENT_LIMIT)
      );
      setError(null);
      setLastUpdatedAt(new Date().toISOString());
    } catch (err) {
      if (!mountedRef.current) return;
      hasLoadedRef.current = true;
      setError(
        errorMessage(err, 'No se pudieron cargar los datos de proyección.')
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
    };
  }, []);

  useEffect(() => {
    if (!isConfigured) {
      setCompetition(DEMO_COMPETITION);
      setGroups(sortGroupsForDisplay(DEMO_GROUPS));
      setMovements(sortMovementsByRecent(DEMO_MOVEMENTS, DISPLAY_MOVEMENT_LIMIT));
      setError(null);
      setIsLoading(false);
      setRealtimeStatus('DISCONNECTED');
      setLastUpdatedAt(DEMO_COMPETITION.updated_at);
      return;
    }

    void loadData();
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

    const competitionId = competition.id;
    const { unsubscribe } = realtimeService.subscribeToCompetition(competitionId, {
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
            DISPLAY_MOVEMENT_LIMIT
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
          setCompetition(payload.new as CompetitionRow);
          setLastUpdatedAt(new Date().toISOString());
        }
      },
      onStatusChange: (newStatus) => {
        if (!mountedRef.current) return;
        setRealtimeStatus(newStatus);

        // Al recuperar la conexión, resincroniza para no perder eventos intermedios.
        if (newStatus === 'SUBSCRIBED') {
          void loadData();
        }
      },
    });

    return () => {
      void unsubscribe();
    };
  }, [competition?.id, isConfigured, loadData]);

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
    connectionState,
    realtimeStatus,
    isLoading,
    error,
    lastUpdatedAt,
  };
}
