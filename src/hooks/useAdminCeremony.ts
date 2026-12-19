import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompetitionResultPublicationRow,
  CompetitionResultRow,
  CompetitionRow,
  GroupRow,
  ProfileRow,
} from '@/types/database';
import {
  competitionDataService,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import { PendingActionTracker } from '@/domain/scoring';
import {
  buildCeremonyStandingsFromGroups,
  createCeremonySnapshot,
} from '@/domain/ceremony';
import {
  getLatestDemoCeremony,
  MOCK_GROUPS,
  readDemoCeremonyStore,
  writeDemoCeremonyStore,
} from '@/utils';
import { useAuth } from '@/hooks/useAuth';

const DEMO_COMPETITION_ID = 'demo-competition';

const DEMO_COMPETITION: CompetitionRow = {
  id: DEMO_COMPETITION_ID,
  name: 'Cena de Gala Juvenil (Demo)',
  description: 'Datos locales de demostración',
  status: 'active',
  min_groups: 6,
  max_groups: 10,
  created_by: null,
  created_at: '2026-12-17T18:00:00Z',
  updated_at: '2026-12-17T18:00:00Z',
};

const DEMO_GROUPS: GroupRow[] = MOCK_GROUPS.map((group, index) => ({
  id: `group-${index + 1}`,
  competition_id: DEMO_COMPETITION_ID,
  name: group.name,
  color: group.color,
  is_active: group.isActive,
  display_order: group.order ?? index + 1,
  score: group.score,
  created_at: group.createdAt ?? '2026-12-17T18:00:00Z',
  updated_at: group.updatedAt ?? '2026-12-17T18:00:00Z',
}));

export interface CeremonyAdminActionResult {
  success: boolean;
  error?: string;
  publication?: CompetitionResultPublicationRow | null;
}

export interface AdminCeremonyState {
  competition: CompetitionRow | null;
  groups: GroupRow[];
  profiles: ProfileRow[];
  publications: CompetitionResultPublicationRow[];
  latestPublication: CompetitionResultPublicationRow | null;
  latestResults: CompetitionResultRow[];
  status: RealtimeSubscriptionStatus;
  isLoading: boolean;
  isPublishing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  publishResults: () => Promise<CeremonyAdminActionResult>;
  canPublish: boolean;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useAdminCeremony(): AdminCeremonyState {
  const {
    user,
    role,
    permissions,
    isConfigured,
  } = useAuth();

  const demoPublications = !isConfigured
    ? readDemoCeremonyStore().publications
    : [];
  const demoLatest = !isConfigured
    ? getLatestDemoCeremony(readDemoCeremonyStore())
    : { publication: null, results: [] };

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : DEMO_COMPETITION
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    isConfigured
      ? []
      : [...DEMO_GROUPS].sort((a, b) => a.display_order - b.display_order)
  );
  const [profiles, setProfiles] = useState<ProfileRow[]>(() =>
    isConfigured ? [] : []
  );
  const [publications, setPublications] = useState<
    CompetitionResultPublicationRow[]
  >(() => demoPublications);
  const [latestPublication, setLatestPublication] =
    useState<CompetitionResultPublicationRow | null>(
      () => demoLatest.publication
    );
  const [latestResults, setLatestResults] = useState<CompetitionResultRow[]>(
    () => demoLatest.results
  );
  const [status, setStatus] = useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [isPublishing, setIsPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const trackerRef = useRef(new PendingActionTracker());
  const reloadTimerRef = useRef<number | undefined>(undefined);

  const competitionRef = useRef(competition);
  const groupsRef = useRef(groups);
  const publicationsRef = useRef(publications);
  const permissionsRef = useRef(permissions);
  const userRef = useRef(user);

  competitionRef.current = competition;
  groupsRef.current = groups;
  publicationsRef.current = publications;
  permissionsRef.current = permissions;
  userRef.current = user;

  const loadLatestPublished = useCallback(async (competitionId: string) => {
    const [loadedPublications, latest] = await Promise.all([
      competitionDataService.getCompetitionResultPublications(competitionId),
      competitionDataService.getLatestPublishedResults(competitionId),
    ]);
    if (!mountedRef.current) return;
    publicationsRef.current = loadedPublications;
    setPublications(loadedPublications);
    setLatestPublication(latest.publication);
    setLatestResults(latest.results);
  }, []);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }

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
        setGroups([]);
        setProfiles([]);
        setPublications([]);
        setLatestPublication(null);
        setLatestResults([]);
        setError(
          'No hay una competencia activa. Activa o crea una competencia para continuar.'
        );
        return;
      }

      const [loadedGroups, loadedProfiles, loadedPublications] =
        await Promise.all([
          competitionDataService.getGroups(activeCompetition.id),
          competitionDataService.getProfiles(),
          competitionDataService.getCompetitionResultPublications(
            activeCompetition.id
          ),
        ]);
      if (!mountedRef.current) return;

      const latestPublication = loadedPublications[0] ?? null;
      const loadedResults = latestPublication
        ? await competitionDataService.getCompetitionResults(
            activeCompetition.id,
            latestPublication.id
          )
        : [];
      if (!mountedRef.current) return;

      hasLoadedRef.current = true;
      setGroups(
        [...loadedGroups].sort((a, b) => {
          if (a.display_order !== b.display_order) {
            return a.display_order - b.display_order;
          }
          return a.name.localeCompare(b.name);
        })
      );
      setProfiles(loadedProfiles);
      publicationsRef.current = loadedPublications;
      setPublications(loadedPublications);
      setLatestPublication(latestPublication);
      setLatestResults(loadedResults);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      hasLoadedRef.current = true;
      setError(
        errorMessage(
          err,
          'No se pudieron cargar los datos de publicación y ceremonia.'
        )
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
    if (isConfigured) {
      void loadData();
      return;
    }

    setIsLoading(false);
    const store = readDemoCeremonyStore();
    const latest = getLatestDemoCeremony(store);
    setCompetition(DEMO_COMPETITION);
    setPublications(store.publications);
    setLatestPublication(latest.publication);
    setLatestResults(latest.results);
    setError(null);
    setStatus('DISCONNECTED');
  }, [isConfigured, loadData]);

  useEffect(() => {
    if (isConfigured) return;

    const profile: ProfileRow = {
      id: user?.id ?? 'demo-operator',
      email: user?.email ?? 'operador@demo.local',
      full_name: user?.fullName ?? 'Operador demo',
      role,
      is_active: true,
      created_at: '2026-12-17T18:00:00Z',
      updated_at: new Date().toISOString(),
    };
    setProfiles([profile]);
  }, [isConfigured, role, user?.email, user?.fullName, user?.id]);

  useEffect(() => {
    if (!isConfigured || !competition?.id) {
      setStatus('DISCONNECTED');
      return;
    }

    const scheduleLatestReload = () => {
      if (!mountedRef.current) return;
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
      reloadTimerRef.current = window.setTimeout(() => {
        const competitionId = competitionRef.current?.id;
        if (competitionId) {
          void loadLatestPublished(competitionId).catch(() => {});
        }
      }, 150);
    };

    const { unsubscribe } = realtimeService.subscribeToCompetition(
      competition.id,
      {
        onResultChange: () => scheduleLatestReload(),
        onStatusChange: (newStatus) => {
          if (!mountedRef.current) return;
          setStatus(newStatus);
          if (newStatus === 'SUBSCRIBED') {
            scheduleLatestReload();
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
  }, [competition?.id, isConfigured, loadLatestPublished]);

  const refresh = useCallback(async () => {
    await loadData();
  }, [loadData]);

  const publishResults = useCallback<
    AdminCeremonyState['publishResults']
  >(async () => {
    if (!permissionsRef.current.canManageCompetitions) {
      return {
        success: false,
        error: 'Tu rol no tiene permiso para publicar resultados.',
      };
    }

    const activeCompetition = competitionRef.current;
    if (!activeCompetition) {
      return {
        success: false,
        error: 'No hay una competencia activa para publicar.',
      };
    }

    const key = 'publish-results';
    if (!trackerRef.current.tryStart(key)) {
      return {
        success: false,
        error: 'Ya hay una publicación de resultados en curso.',
      };
    }

    setIsPublishing(true);
    try {
      if (!isConfigured) {
        const store = readDemoCeremonyStore();
        const standings = buildCeremonyStandingsFromGroups(groupsRef.current);
        if (standings.length === 0) {
          return {
            success: false,
            error: 'No hay grupos activos para publicar la clasificación.',
          };
        }

        const snapshot = createCeremonySnapshot({
          competitionId: activeCompetition.id,
          standings,
          existingPublications: store.publications,
          publishedBy: userRef.current?.id ?? 'demo-operator',
        });
        const nextStore = {
          publications: [snapshot.publication, ...store.publications].sort(
            (a, b) => b.publication_number - a.publication_number
          ),
          results: [...store.results, ...snapshot.results],
        };
        writeDemoCeremonyStore(nextStore);
        publicationsRef.current = nextStore.publications;
        setPublications(nextStore.publications);
        setLatestPublication(snapshot.publication);
        setLatestResults(snapshot.results);
        return { success: true, publication: snapshot.publication };
      }

      const expectedPublications = publicationsRef.current.length;
      const { data, error: rpcError } =
        await competitionDataService.publishCompetitionResults({
          competitionId: activeCompetition.id,
          expectedPublications,
        });

      if (rpcError) {
        void loadLatestPublished(activeCompetition.id).catch(() => {});
        return { success: false, error: rpcError.message };
      }

      await loadLatestPublished(activeCompetition.id);
      return { success: true, publication: data };
    } catch (err) {
      return {
        success: false,
        error: errorMessage(err, 'No se pudieron publicar los resultados.'),
      };
    } finally {
      trackerRef.current.finish(key);
      setIsPublishing(false);
    }
  }, [isConfigured, loadLatestPublished]);

  return {
    competition,
    groups,
    profiles,
    publications,
    latestPublication,
    latestResults,
    status,
    isLoading,
    isPublishing,
    error,
    refresh,
    publishResults,
    canPublish: permissions.canManageCompetitions,
  };
}
