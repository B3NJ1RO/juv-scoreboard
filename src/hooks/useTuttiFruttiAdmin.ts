import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompetitionRow } from '@/types/database';
import type {
  TuttiFruttiActionResult,
  TuttiFruttiAdminState,
  TuttiFruttiScore,
} from '@/types/tuttiFrutti';
import { competitionDataService, tuttiFruttiService } from '@/services/supabase';
import {
  readDemoScoreboardStore,
  subscribeDemoScoreboardStorage,
  subscribeDemoTuttiFrutti,
} from '@/utils';
import { useAuth } from '@/hooks/useAuth';

const ADMIN_POLL_INTERVAL_MS = 1_000;

export interface TuttiFruttiAdminHookState {
  competition: CompetitionRow | null;
  adminState: TuttiFruttiAdminState | null;
  isLoading: boolean;
  isActing: boolean;
  error: string | null;
  clockOffsetMs: number;
  canOperate: boolean;
  refresh: () => Promise<void>;
  createSection: (name: string) => Promise<TuttiFruttiActionResult>;
  updateSection: (
    sectionId: string,
    patch: { name?: string; displayOrder?: number; isActive?: boolean }
  ) => Promise<TuttiFruttiActionResult>;
  deleteSection: (sectionId: string) => Promise<TuttiFruttiActionResult>;
  ensureTokens: () => Promise<TuttiFruttiActionResult>;
  createMatch: (name: string) => Promise<TuttiFruttiActionResult>;
  startRound: () => Promise<TuttiFruttiActionResult>;
  lockRound: (letter: string) => Promise<TuttiFruttiActionResult>;
  beginRound: (roundId?: string) => Promise<TuttiFruttiActionResult>;
  setReviewGroup: (
    groupId: string,
    roundId?: string
  ) => Promise<TuttiFruttiActionResult>;
  finishRound: (roundId?: string) => Promise<TuttiFruttiActionResult>;
  scoreAnswer: (
    answerId: string,
    score: TuttiFruttiScore
  ) => Promise<TuttiFruttiActionResult>;
  publishRound: (roundId?: string) => Promise<TuttiFruttiActionResult>;
  finishMatch: () => Promise<TuttiFruttiActionResult>;
  setScene: (
    scene: 'tutti_frutti' | 'scoreboard'
  ) => Promise<TuttiFruttiActionResult>;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useTuttiFruttiAdmin(): TuttiFruttiAdminHookState {
  const { permissions, isConfigured } = useAuth();
  const canOperate = Boolean(permissions.canPlayTuttiFrutti);

  const demoInitial = !isConfigured ? readDemoScoreboardStore() : null;

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    demoInitial ? demoInitial.competition : null
  );
  const [adminState, setAdminState] =
    useState<TuttiFruttiAdminState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const mountedRef = useRef(true);
  const competitionIdRef = useRef<string | null>(
    demoInitial ? demoInitial.competition.id : null
  );
  const adminStateRef = useRef<TuttiFruttiAdminState | null>(null);
  const permissionsRef = useRef(permissions);
  const pendingRef = useRef<Set<string>>(new Set());
  const pollingRef = useRef<number | undefined>(undefined);

  adminStateRef.current = adminState;
  permissionsRef.current = permissions;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollingRef.current) window.clearInterval(pollingRef.current);
    };
  }, []);

  const loadState = useCallback(async (competitionId: string) => {
    try {
      const next = await tuttiFruttiService.getAdminState(competitionId);
      if (!mountedRef.current) return;
      setAdminState(next);
      const serverMs = Date.parse(next.serverNow);
      if (Number.isFinite(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
      }
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudo cargar el estado de Tutti Frutti.')
      );
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!isConfigured) {
      const store = readDemoScoreboardStore();
      if (!mountedRef.current) return;
      competitionIdRef.current = store.competition.id;
      setCompetition(store.competition);
      setIsLoading(true);
      await loadState(store.competition.id);
      if (!mountedRef.current) return;
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const active = await competitionDataService.getActiveCompetition();
      if (!mountedRef.current) return;
      if (!active) {
        competitionIdRef.current = null;
        setCompetition(null);
        setAdminState(null);
        setError(
          'No hay una competencia activa. Actívala para operar Tutti Frutti.'
        );
        return;
      }
      competitionIdRef.current = active.id;
      setCompetition(active);
      await loadState(active.id);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        errorMessage(err, 'No se pudo cargar Tutti Frutti.')
      );
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [isConfigured, loadState]);

  const refresh = useCallback(async () => {
    if (!isConfigured) {
      const store = readDemoScoreboardStore();
      competitionIdRef.current = store.competition.id;
      setCompetition(store.competition);
      await loadState(store.competition.id);
      return;
    }
    await loadAll();
  }, [isConfigured, loadAll, loadState]);

  useEffect(() => {
    if (isConfigured) {
      void loadAll();
      return;
    }

    const syncDemo = () => {
      const store = readDemoScoreboardStore();
      if (!mountedRef.current) return;
      competitionIdRef.current = store.competition.id;
      setCompetition(store.competition);
      void loadState(store.competition.id).finally(() => {
        if (mountedRef.current) setIsLoading(false);
      });
    };

    syncDemo();
    const unsubscribers = [
      subscribeDemoTuttiFrutti(() => {
        const id = competitionIdRef.current;
        if (id) void loadState(id);
      }),
      subscribeDemoScoreboardStorage(syncDemo),
    ];
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [isConfigured, loadAll, loadState]);

  useEffect(() => {
    if (!isConfigured || !competition?.id) return;
    const competitionId = competition.id;
    const poll = () => {
      void loadState(competitionId);
    };
    poll();
    pollingRef.current = window.setInterval(poll, ADMIN_POLL_INTERVAL_MS);
    return () => {
      if (pollingRef.current) window.clearInterval(pollingRef.current);
    };
  }, [competition?.id, isConfigured, loadState]);

  const execute = useCallback(
    async <T = Record<string, unknown>,>(
      key: string,
      action: () => Promise<TuttiFruttiActionResult<T>>
    ): Promise<TuttiFruttiActionResult<T>> => {
      if (!permissionsRef.current.canPlayTuttiFrutti) {
        return {
          success: false,
          error: 'Tu rol no tiene permiso para operar Tutti Frutti.',
        };
      }
      if (pendingRef.current.has(key)) {
        return {
          success: false,
          error: 'Ya hay una acción en curso para este elemento.',
        };
      }
      pendingRef.current.add(key);
      setPendingCount(pendingRef.current.size);
      try {
        const result = await action();
        const competitionId = competitionIdRef.current;
        if (result.success && competitionId) {
          await loadState(competitionId);
        }
        return result;
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo completar la acción.'),
        };
      } finally {
        pendingRef.current.delete(key);
        if (mountedRef.current) setPendingCount(pendingRef.current.size);
      }
    },
    [loadState]
  );

  const createSection = useCallback(
    (name: string) =>
      execute('section:create', () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.createSection(competitionId, name);
      }),
    [execute]
  );

  const updateSection = useCallback(
    (
      sectionId: string,
      patch: { name?: string; displayOrder?: number; isActive?: boolean }
    ) =>
      execute(`section:update:${sectionId}`, () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.updateSection(
          competitionId,
          sectionId,
          patch
        );
      }),
    [execute]
  );

  const deleteSection = useCallback(
    (sectionId: string) =>
      execute(`section:delete:${sectionId}`, () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.deleteSection(competitionId, sectionId);
      }),
    [execute]
  );

  const ensureTokens = useCallback(
    () =>
      execute('tokens:ensure', () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.ensureTokens(competitionId);
      }),
    [execute]
  );

  const createMatch = useCallback(
    (name: string) =>
      execute('match:create', () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.createMatch(competitionId, name);
      }),
    [execute]
  );

  const startRound = useCallback(
    () =>
      execute('round:start', () => {
        const matchId = adminStateRef.current?.match?.id;
        if (!matchId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una partida activa.',
          });
        }
        return tuttiFruttiService.startRound(matchId);
      }),
    [execute]
  );

  const lockRound = useCallback(
    (letter: string) =>
      execute('round:lock', () => {
        const roundId = adminStateRef.current?.round?.id;
        if (!roundId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una ronda en sorteo.',
          });
        }
        return tuttiFruttiService.lockRound(roundId, letter);
      }),
    [execute]
  );

  const beginRound = useCallback(
    (roundId?: string) =>
      execute('round:begin', () => {
        const target = roundId ?? adminStateRef.current?.round?.id;
        if (!target) {
          return Promise.resolve({
            success: false,
            error: 'No hay una ronda con letra fijada.',
          });
        }
        return tuttiFruttiService.beginRound(target);
      }),
    [execute]
  );

  const setReviewGroup = useCallback(
    (groupId: string, roundId?: string) =>
      execute('round:review-group', () => {
        const target = roundId ?? adminStateRef.current?.round?.id;
        if (!target) {
          return Promise.resolve({
            success: false,
            error: 'No hay una ronda en revisión.',
          });
        }
        return tuttiFruttiService.setReviewGroup(target, groupId);
      }),
    [execute]
  );

  const finishRound = useCallback(
    (roundId?: string) =>
      execute('round:finish', () => {
        const target = roundId ?? adminStateRef.current?.round?.id;
        if (!target) {
          return Promise.resolve({
            success: false,
            error: 'No hay una ronda activa.',
          });
        }
        return tuttiFruttiService.finishRound(target);
      }),
    [execute]
  );

  const scoreAnswer = useCallback(
    (answerId: string, score: TuttiFruttiScore) =>
      execute(`answer:score:${answerId}`, () =>
        tuttiFruttiService.scoreAnswer(answerId, score)
      ),
    [execute]
  );

  const publishRound = useCallback(
    (roundId?: string) =>
      execute('round:publish', () => {
        const target = roundId ?? adminStateRef.current?.round?.id;
        if (!target) {
          return Promise.resolve({
            success: false,
            error: 'No hay una ronda para publicar.',
          });
        }
        return tuttiFruttiService.publishRound(target);
      }),
    [execute]
  );

  const finishMatch = useCallback(
    () =>
      execute('match:finish', () => {
        const matchId = adminStateRef.current?.match?.id;
        if (!matchId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una partida activa.',
          });
        }
        return tuttiFruttiService.finishMatch(matchId);
      }),
    [execute]
  );

  const setScene = useCallback(
    (scene: 'tutti_frutti' | 'scoreboard') =>
      execute(`scene:${scene}`, () => {
        const competitionId = competitionIdRef.current;
        if (!competitionId) {
          return Promise.resolve({
            success: false,
            error: 'No hay una competencia activa.',
          });
        }
        return tuttiFruttiService.setScene(competitionId, scene);
      }),
    [execute]
  );

  return {
    competition,
    adminState,
    isLoading,
    isActing: pendingCount > 0,
    error,
    clockOffsetMs,
    canOperate,
    refresh,
    createSection,
    updateSection,
    deleteSection,
    ensureTokens,
    createMatch,
    startRound,
    lockRound,
    beginRound,
    setReviewGroup,
    finishRound,
    scoreAnswer,
    publishRound,
    finishMatch,
    setScene,
  };
}
