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
  DEFAULT_DEMO_COMPETITION,
  getLatestDemoCeremony,
  readDemoCeremonyStore,
  readDemoDisplayState,
  readDemoScoreboardStore,
  subscribeDemoCeremonyStorage,
  writeDemoCeremonyStore,
  writeDemoDisplayState,
} from '@/utils';
import { useAuth } from '@/hooks/useAuth';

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
  isDeleting: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  publishResults: () => Promise<CeremonyAdminActionResult>;
  deletePublication: (
    publicationId: string
  ) => Promise<CeremonyAdminActionResult>;
  canPublish: boolean;
  canDelete: boolean;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useAdminCeremony(): AdminCeremonyState {
  const { user, role, permissions, isConfigured } = useAuth();

  const demoStore = !isConfigured ? readDemoCeremonyStore() : null;
  const demoScoreboard = !isConfigured ? readDemoScoreboardStore() : null;
  const demoLatest = !isConfigured
    ? getLatestDemoCeremony(demoStore!)
    : { publication: null, results: [] };

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : demoScoreboard?.competition ?? DEFAULT_DEMO_COMPETITION
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    isConfigured ? [] : [...(demoScoreboard?.groups ?? [])]
  );
  const [profiles, setProfiles] = useState<ProfileRow[]>(() =>
    isConfigured ? [] : [...(demoScoreboard?.profiles ?? [])]
  );
  const [publications, setPublications] = useState<
    CompetitionResultPublicationRow[]
  >(() => demoStore?.publications ?? []);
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
  const [isDeleting, setIsDeleting] = useState(false);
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
      const sb = readDemoScoreboardStore();
      const store = readDemoCeremonyStore();
      const latest = getLatestDemoCeremony(store);
      if (!mountedRef.current) return;
      setCompetition(sb.competition);
      setGroups(sb.groups);
      setProfiles(sb.profiles);
      publicationsRef.current = store.publications;
      setPublications(store.publications);
      setLatestPublication(latest.publication);
      setLatestResults(latest.results);
      setIsLoading(false);
      setStatus('DISCONNECTED');
      setError(null);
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
    const syncDemo = () => {
      const store = readDemoCeremonyStore();
      const latest = getLatestDemoCeremony(store);
      const sb = readDemoScoreboardStore();
      if (!mountedRef.current) return;
      setCompetition(sb.competition);
      setGroups(sb.groups);
      setProfiles(sb.profiles);
      publicationsRef.current = store.publications;
      setPublications(store.publications);
      setLatestPublication(latest.publication);
      setLatestResults(latest.results);
      setError(null);
      setStatus('DISCONNECTED');
      setIsLoading(false);
    };
    syncDemo();
    return subscribeDemoCeremonyStorage(syncDemo);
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
    setProfiles((previous) => [
      profile,
      ...previous.filter((item) => item.id !== profile.id),
    ]);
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
        onPublicationChange: () => scheduleLatestReload(),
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

  const deletePublication = useCallback<
    AdminCeremonyState['deletePublication']
  >(async (publicationId) => {
    if (!permissionsRef.current.canManageUsers) {
      return {
        success: false,
        error: 'Solo Superadmin puede eliminar versiones del historial.',
      };
    }

    const activeCompetition = competitionRef.current;
    if (!activeCompetition) {
      return {
        success: false,
        error: 'No hay una competencia activa.',
      };
    }

    const key = `delete-publication:${publicationId}`;
    if (!trackerRef.current.tryStart(key)) {
      return {
        success: false,
        error: 'Ya hay una operación en curso para esta versión.',
      };
    }

    setIsDeleting(true);
    try {
      if (!isConfigured) {
        const store = readDemoCeremonyStore();
        const removed = store.publications.find(
          (item) => item.id === publicationId
        );
        if (!removed) {
          return { success: false, error: 'La publicación indicada no existe.' };
        }
        const nextStore = {
          publications: store.publications.filter(
            (item) => item.id !== publicationId
          ),
          results: store.results.filter(
            (result) => result.publication_id !== publicationId
          ),
        };
        writeDemoCeremonyStore(nextStore);
        const display = readDemoDisplayState();
        if (display.ceremony_publication_id === publicationId) {
          writeDemoDisplayState({
            ...display,
            scene: 'scoreboard',
            ceremony_publication_id: null,
          });
        }
        const latest = getLatestDemoCeremony(nextStore);
        publicationsRef.current = nextStore.publications;
        setPublications(nextStore.publications);
        setLatestPublication(latest.publication);
        setLatestResults(latest.results);
        return { success: true, publication: removed };
      }

      const { success, error: rpcError } =
        await competitionDataService.deleteCompetitionResultPublication({
          publicationId,
        });
      if (rpcError) return { success: false, error: rpcError.message };
      if (!success) {
        return {
          success: false,
          error: 'No se pudo eliminar la versión del historial.',
        };
      }
      await loadLatestPublished(activeCompetition.id);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: errorMessage(
          err,
          'No se pudo eliminar la versión del historial.'
        ),
      };
    } finally {
      trackerRef.current.finish(key);
      setIsDeleting(false);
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
    isDeleting,
    error,
    refresh,
    publishResults,
    deletePublication,
    canPublish: permissions.canManageCompetitions,
    canDelete: permissions.canManageUsers,
  };
}
