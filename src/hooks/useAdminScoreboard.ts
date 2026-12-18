import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompetitionRow,
  GroupRow,
  ProfileRow,
  ScoreMovementRow,
} from '@/types/database';
import type { RolePermissions } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import {
  competitionDataService,
  isSupabaseConfigured,
  realtimeService,
  type RealtimeSubscriptionStatus,
} from '@/services/supabase';
import {
  PendingActionTracker,
  parseScoreInput,
  validateMovementReason,
  normalizeMovementReason,
} from '@/domain/scoring';
import { MOCK_GROUPS, MOCK_HISTORY } from '@/utils/mockData';

const MOVEMENT_FETCH_LIMIT = 200;
const DEMO_COMPETITION_ID = 'demo-competition';
const DEMO_OPERATOR_ID = 'demo-operator';

const DEMO_PROFILES: ProfileRow[] = [
  {
    id: 'demo-profile-joel',
    email: 'joel@demo.local',
    full_name: 'Superadmin (Joel)',
    role: 'Superadmin',
    is_active: true,
    created_at: '2026-12-17T18:00:00Z',
    updated_at: '2026-12-17T18:00:00Z',
  },
  {
    id: 'demo-profile-sofia',
    email: 'sofia@demo.local',
    full_name: 'Admin (Sofía)',
    role: 'Admin',
    is_active: true,
    created_at: '2026-12-17T18:00:00Z',
    updated_at: '2026-12-17T18:00:00Z',
  },
  {
    id: 'demo-profile-mateo',
    email: 'mateo@demo.local',
    full_name: 'Helper (Mateo)',
    role: 'Helper',
    is_active: true,
    created_at: '2026-12-17T18:00:00Z',
    updated_at: '2026-12-17T18:00:00Z',
  },
];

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

const DEMO_PROFILE_BY_NAME = new Map(
  DEMO_PROFILES.map((profile) => [profile.full_name ?? '', profile.id])
);

const DEMO_MOVEMENTS: ScoreMovementRow[] = MOCK_HISTORY.map((movement) => ({
  id: movement.id,
  competition_id: DEMO_COMPETITION_ID,
  group_id: movement.groupId,
  points: movement.points,
  operation_type: movement.operationType,
  reason: movement.reason ?? null,
  created_by:
    DEMO_PROFILE_BY_NAME.get(movement.responsibleUser) ?? DEMO_OPERATOR_ID,
  undone: movement.undone,
  undone_at: movement.undoneAt ?? null,
  undone_by: movement.undoneBy ?? null,
  related_movement_id: movement.relatedMovementId ?? null,
  created_at: movement.timestamp,
}));

export interface AdminActionResult {
  success: boolean;
  error?: string;
}

export interface AdminScoreboardState {
  competition: CompetitionRow | null;
  groups: GroupRow[];
  movements: ScoreMovementRow[];
  profiles: ProfileRow[];
  status: RealtimeSubscriptionStatus;
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  recordScore: (payload: {
    groupId: string;
    points: number;
    operationType: 'quick' | 'custom';
    reason?: string;
  }) => Promise<AdminActionResult>;
  recordBulkScore: (payload: {
    points: number;
    reason?: string;
  }) => Promise<AdminActionResult>;
  undoMovement: (movementId: string) => Promise<AdminActionResult>;
  createGroup: (payload: {
    name: string;
    color: string;
  }) => Promise<AdminActionResult>;
  updateGroup: (payload: {
    groupId: string;
    name: string;
    color: string;
    isActive: boolean;
  }) => Promise<AdminActionResult>;
  deleteGroup: (groupId: string) => Promise<AdminActionResult>;
  pendingGroupIds: ReadonlySet<string>;
  pendingMovementIds: ReadonlySet<string>;
  isBulkPending: boolean;
  isGroupMutationPending: boolean;
}

function compareGroups(a: GroupRow, b: GroupRow): number {
  if (a.display_order !== b.display_order) {
    return a.display_order - b.display_order;
  }
  return a.name.localeCompare(b.name);
}

function sortGroups(groups: GroupRow[]): GroupRow[] {
  return [...groups].sort(compareGroups);
}

function mergeMovement(
  movements: ScoreMovementRow[],
  movement: ScoreMovementRow
): ScoreMovementRow[] {
  const withoutCurrent = movements.filter((item) => item.id !== movement.id);
  return [movement, ...withoutCurrent]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MOVEMENT_FETCH_LIMIT);
}

function makeDemoId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useAdminScoreboard(): AdminScoreboardState {
  const { user, role, permissions } = useAuth();
  const isConfigured = isSupabaseConfigured();

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    isConfigured ? null : DEMO_COMPETITION
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    isConfigured ? [] : sortGroups(DEMO_GROUPS.map((group) => ({ ...group })))
  );
  const [movements, setMovements] = useState<ScoreMovementRow[]>(() =>
    isConfigured
      ? []
      : DEMO_MOVEMENTS.map((movement) => ({ ...movement }))
  );
  const [profiles, setProfiles] = useState<ProfileRow[]>(() =>
    isConfigured ? [] : DEMO_PROFILES.map((profile) => ({ ...profile }))
  );
  const [status, setStatus] = useState<RealtimeSubscriptionStatus>('DISCONNECTED');
  const [isLoading, setIsLoading] = useState<boolean>(isConfigured);
  const [error, setError] = useState<string | null>(null);
  const [pendingGroupIds, setPendingGroupIds] = useState<Set<string>>(
    () => new Set()
  );
  const [pendingMovementIds, setPendingMovementIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isBulkPending, setIsBulkPending] = useState(false);
  const [isGroupMutationPending, setIsGroupMutationPending] = useState(false);

  const mountedRef = useRef(true);
  const loadRequestRef = useRef(0);
  const trackerRef = useRef(new PendingActionTracker());
  const groupsRef = useRef(groups);
  const movementsRef = useRef(movements);
  const competitionRef = useRef(competition);
  const permissionsRef = useRef<RolePermissions>(permissions);

  groupsRef.current = groups;
  movementsRef.current = movements;
  competitionRef.current = competition;
  permissionsRef.current = permissions;

  const setGroupPending = useCallback((groupId: string, pending: boolean) => {
    setPendingGroupIds((previous) => {
      const next = new Set(previous);
      if (pending) next.add(groupId);
      else next.delete(groupId);
      return next;
    });
  }, []);

  const setMovementPending = useCallback((movementId: string, pending: boolean) => {
    setPendingMovementIds((previous) => {
      const next = new Set(previous);
      if (pending) next.add(movementId);
      else next.delete(movementId);
      return next;
    });
  }, []);

  const reloadGroupsAndMovements = useCallback(
    async (competitionId: string) => {
      const [loadedGroups, loadedMovements] = await Promise.all([
        competitionDataService.getGroups(competitionId),
        competitionDataService.getScoreMovements(competitionId, MOVEMENT_FETCH_LIMIT),
      ]);
      if (!mountedRef.current) return;
      setGroups(sortGroups(loadedGroups));
      setMovements(loadedMovements);
    },
    []
  );

  const reloadGroups = useCallback(async (competitionId: string) => {
    const loadedGroups = await competitionDataService.getGroups(competitionId);
    if (!mountedRef.current) return;
    setGroups(sortGroups(loadedGroups));
  }, []);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }

    const requestId = loadRequestRef.current + 1;
    loadRequestRef.current = requestId;
    setIsLoading(true);
    setError(null);

    try {
      const activeCompetition = await competitionDataService.getActiveCompetition();
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;

      setCompetition(activeCompetition);

      if (!activeCompetition) {
        setGroups([]);
        setMovements([]);
        setProfiles([]);
        setError('No hay una competencia activa. Activa o crea una competencia para continuar.');
        return;
      }

      const [loadedGroups, loadedMovements, loadedProfiles] = await Promise.all([
        competitionDataService.getGroups(activeCompetition.id),
        competitionDataService.getScoreMovements(
          activeCompetition.id,
          MOVEMENT_FETCH_LIMIT
        ),
        competitionDataService.getProfiles(),
      ]);

      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setGroups(sortGroups(loadedGroups));
      setMovements(loadedMovements);
      setProfiles(loadedProfiles);
    } catch (err) {
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setError(
        errorMessage(err, 'No se pudieron cargar los datos administrativos.')
      );
    } finally {
      if (mountedRef.current && requestId === loadRequestRef.current) {
        setIsLoading(false);
      }
    }
  }, [isConfigured]);

  useEffect(() => {
    mountedRef.current = true;
    if (!isConfigured) {
      setIsLoading(false);
      return () => {
        mountedRef.current = false;
      };
    }

    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [isConfigured, loadData]);

  useEffect(() => {
    if (isConfigured) return;

    const operatorProfile: ProfileRow = {
      id: DEMO_OPERATOR_ID,
      email: user?.email ?? 'operador@demo.local',
      full_name: user?.fullName ?? 'Operador demo',
      role,
      is_active: true,
      created_at: '2026-12-17T18:00:00Z',
      updated_at: new Date().toISOString(),
    };

    setProfiles((previous) => [
      operatorProfile,
      ...previous.filter((profile) => profile.id !== DEMO_OPERATOR_ID),
    ]);
  }, [isConfigured, role, user?.email, user?.fullName]);

  useEffect(() => {
    if (!isConfigured || !competition?.id) {
      setStatus('DISCONNECTED');
      return;
    }

    const competitionId = competition.id;
    const { unsubscribe } = realtimeService.subscribeToCompetition(competitionId, {
      onGroupChange: (payload) => {
        if (payload.eventType === 'INSERT') {
          const newGroup = payload.new as GroupRow;
          setGroups((previous) =>
            sortGroups([
              ...previous.filter((group) => group.id !== newGroup.id),
              newGroup,
            ])
          );
        } else if (payload.eventType === 'UPDATE') {
          const updated = payload.new as GroupRow;
          setGroups((previous) =>
            sortGroups(
              previous.map((group) =>
                group.id === updated.id ? updated : group
              )
            )
          );
        } else if (payload.eventType === 'DELETE') {
          const removed = payload.old as Partial<GroupRow>;
          if (removed.id) {
            setGroups((previous) =>
              previous.filter((group) => group.id !== removed.id)
            );
          }
        }
      },
      onMovementChange: (payload) => {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          setMovements((previous) =>
            mergeMovement(previous, payload.new as ScoreMovementRow)
          );
        }
      },
      onCompetitionChange: (payload) => {
        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          setCompetition(payload.new as CompetitionRow);
        } else if (payload.eventType === 'DELETE') {
          setCompetition(null);
        }
      },
      onStatusChange: (newStatus) => {
        setStatus(newStatus);
      },
    });

    return () => {
      void unsubscribe();
    };
  }, [isConfigured, competition?.id]);

  const refresh = useCallback(async () => {
    await loadData();
  }, [loadData]);

  const reloadAfterMutation = useCallback(
    async (competitionId: string) => {
      try {
        await reloadGroupsAndMovements(competitionId);
      } catch (err) {
        setError(
          errorMessage(
            err,
            'La operación se guardó, pero no se pudo actualizar la vista.'
          )
        );
      }
    },
    [reloadGroupsAndMovements]
  );

  const recordScore = useCallback<AdminScoreboardState['recordScore']>(
    async ({ groupId, points, operationType, reason }) => {
      if (!permissionsRef.current.canRecordPoints) {
        return { success: false, error: 'Tu rol no tiene permiso para registrar puntos.' };
      }

      const pointsValidation = parseScoreInput(points);
      if (!pointsValidation.valid || pointsValidation.value === null) {
        return {
          success: false,
          error: pointsValidation.error ?? 'Cantidad de puntos inválida.',
        };
      }

      const reasonError = validateMovementReason(reason);
      if (reasonError) return { success: false, error: reasonError };

      const key = `score:${groupId}`;
      if (!trackerRef.current.tryStart(key)) {
        return {
          success: false,
          error: 'Ya hay una operación en curso para este grupo.',
        };
      }

      setGroupPending(groupId, true);
      try {
        if (!isConfigured) {
          const currentGroup = groupsRef.current.find((group) => group.id === groupId);
          if (!currentGroup) {
            return { success: false, error: 'El grupo indicado no existe.' };
          }
          if (!currentGroup.is_active) {
            return { success: false, error: 'El grupo está inactivo.' };
          }

          const now = new Date().toISOString();
          const newMovement: ScoreMovementRow = {
            id: makeDemoId('mov'),
            competition_id: DEMO_COMPETITION_ID,
            group_id: groupId,
            points: pointsValidation.value,
            operation_type: operationType,
            reason: normalizeMovementReason(reason) ?? null,
            created_by: DEMO_OPERATOR_ID,
            undone: false,
            undone_at: null,
            undone_by: null,
            related_movement_id: null,
            created_at: now,
          };

          setMovements((previous) => mergeMovement(previous, newMovement));
          setGroups((previous) =>
            previous.map((group) =>
              group.id === groupId
                ? {
                    ...group,
                    score: group.score + pointsValidation.value!,
                    updated_at: now,
                  }
                : group
            )
          );
          return { success: true };
        }

        const { error: rpcError } = await competitionDataService.recordScoreMovement({
          groupId,
          points: pointsValidation.value,
          operationType,
          reason,
        });

        if (rpcError) return { success: false, error: rpcError.message };

        const competitionId = competitionRef.current?.id;
        if (competitionId) await reloadAfterMutation(competitionId);
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo registrar el movimiento.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setGroupPending(groupId, false);
      }
    },
    [isConfigured, reloadAfterMutation, setGroupPending]
  );

  const recordBulkScore = useCallback<AdminScoreboardState['recordBulkScore']>(
    async ({ points, reason }) => {
      if (!permissionsRef.current.canRecordPoints) {
        return { success: false, error: 'Tu rol no tiene permiso para registrar puntos.' };
      }

      const pointsValidation = parseScoreInput(points);
      if (!pointsValidation.valid || pointsValidation.value === null) {
        return {
          success: false,
          error: pointsValidation.error ?? 'Cantidad de puntos inválida.',
        };
      }

      const reasonError = validateMovementReason(reason);
      if (reasonError) return { success: false, error: reasonError };

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      const key = 'bulk';
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'Ya hay una operación global en curso.' };
      }

      setIsBulkPending(true);
      try {
        if (!isConfigured) {
          const activeGroups = groupsRef.current.filter((group) => group.is_active);
          if (activeGroups.length === 0) {
            return { success: false, error: 'No hay grupos activos.' };
          }

          const now = new Date().toISOString();
          const normalizedReason = normalizeMovementReason(reason) ?? null;
          const newMovements: ScoreMovementRow[] = activeGroups.map((group) => ({
            id: makeDemoId('mov'),
            competition_id: activeCompetition.id,
            group_id: group.id,
            points: pointsValidation.value!,
            operation_type: 'bulk',
            reason: normalizedReason,
            created_by: DEMO_OPERATOR_ID,
            undone: false,
            undone_at: null,
            undone_by: null,
            related_movement_id: null,
            created_at: now,
          }));

          setMovements((previous) =>
            [...newMovements, ...previous]
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, MOVEMENT_FETCH_LIMIT)
          );
          setGroups((previous) =>
            previous.map((group) =>
              group.is_active
                ? {
                    ...group,
                    score: group.score + pointsValidation.value!,
                    updated_at: now,
                  }
                : group
            )
          );
          return { success: true };
        }

        const { error: rpcError } = await competitionDataService.recordBulkScore({
          competitionId: activeCompetition.id,
          points: pointsValidation.value,
          reason,
        });

        if (rpcError) return { success: false, error: rpcError.message };
        await reloadAfterMutation(activeCompetition.id);
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo aplicar la puntuación global.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setIsBulkPending(false);
      }
    },
    [isConfigured, reloadAfterMutation]
  );

  const undoMovement = useCallback<AdminScoreboardState['undoMovement']>(
    async (movementId) => {
      if (!permissionsRef.current.canUndoMovements) {
        return { success: false, error: 'Tu rol no tiene permiso para deshacer movimientos.' };
      }

      const key = `undo:${movementId}`;
      if (!trackerRef.current.tryStart(key)) {
        return {
          success: false,
          error: 'Este movimiento ya se está revirtiendo.',
        };
      }

      setMovementPending(movementId, true);
      try {
        if (!isConfigured) {
          const target = movementsRef.current.find(
            (movement) => movement.id === movementId
          );
          if (!target) {
            return { success: false, error: 'El movimiento no existe.' };
          }
          if (target.undone) {
            return {
              success: false,
              error: 'El movimiento ya fue revertido con anterioridad.',
            };
          }

          const now = new Date().toISOString();
          setMovements((previous) =>
            previous.map((movement) =>
              movement.id === movementId
                ? {
                    ...movement,
                    undone: true,
                    undone_at: now,
                    undone_by: DEMO_OPERATOR_ID,
                  }
                : movement
            )
          );
          setGroups((previous) =>
            previous.map((group) =>
              group.id === target.group_id
                ? {
                    ...group,
                    score: group.score - target.points,
                    updated_at: now,
                  }
                : group
            )
          );
          return { success: true };
        }

        const { error: rpcError } =
          await competitionDataService.undoScoreMovement({ movementId });

        if (rpcError) return { success: false, error: rpcError.message };

        const competitionId = competitionRef.current?.id;
        if (competitionId) await reloadAfterMutation(competitionId);
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo deshacer el movimiento.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setMovementPending(movementId, false);
      }
    },
    [isConfigured, reloadAfterMutation, setMovementPending]
  );

  const createGroup = useCallback<AdminScoreboardState['createGroup']>(
    async ({ name, color }) => {
      if (!permissionsRef.current.canManageGroups) {
        return { success: false, error: 'Tu rol no tiene permiso para gestionar grupos.' };
      }

      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > 80) {
        return {
          success: false,
          error: 'El nombre es obligatorio y no puede superar 80 caracteres.',
        };
      }
      if (!/^#[0-9a-fA-F]{6}$/.test(color.trim())) {
        return {
          success: false,
          error: 'El color debe tener formato hexadecimal #RRGGBB.',
        };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      const key = 'create-group';
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'Ya se está creando un grupo.' };
      }

      setIsGroupMutationPending(true);
      try {
        if (!isConfigured) {
          const currentGroups = groupsRef.current;
          if (currentGroups.length >= activeCompetition.max_groups) {
            return {
              success: false,
              error: `No se pueden crear más de ${activeCompetition.max_groups} grupos.`,
            };
          }
          if (
            currentGroups.some(
              (group) => group.name.toLowerCase() === trimmedName.toLowerCase()
            )
          ) {
            return { success: false, error: 'Ya existe un grupo con ese nombre.' };
          }

          const now = new Date().toISOString();
          const nextOrder =
            Math.max(0, ...currentGroups.map((group) => group.display_order)) + 1;
          const newGroup: GroupRow = {
            id: makeDemoId('group'),
            competition_id: activeCompetition.id,
            name: trimmedName,
            color: color.trim(),
            is_active: true,
            display_order: nextOrder,
            score: 0,
            created_at: now,
            updated_at: now,
          };

          setGroups((previous) => sortGroups([...previous, newGroup]));
          return { success: true };
        }

        const { error: rpcError } = await competitionDataService.createGroup({
          competitionId: activeCompetition.id,
          name: trimmedName,
          color: color.trim(),
        });

        if (rpcError) return { success: false, error: rpcError.message };

        try {
          await reloadGroups(activeCompetition.id);
        } catch (err) {
          setError(
            errorMessage(err, 'El grupo se creó, pero no se pudo recargar la lista.')
          );
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo crear el grupo.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setIsGroupMutationPending(false);
      }
    },
    [isConfigured, reloadGroups]
  );

  const updateGroup = useCallback<AdminScoreboardState['updateGroup']>(
    async ({ groupId, name, color, isActive }) => {
      if (!permissionsRef.current.canManageGroups) {
        return { success: false, error: 'Tu rol no tiene permiso para gestionar grupos.' };
      }

      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > 80) {
        return {
          success: false,
          error: 'El nombre es obligatorio y no puede superar 80 caracteres.',
        };
      }
      if (!/^#[0-9a-fA-F]{6}$/.test(color.trim())) {
        return {
          success: false,
          error: 'El color debe tener formato hexadecimal #RRGGBB.',
        };
      }

      const key = `group:${groupId}`;
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'El grupo ya tiene una operación en curso.' };
      }

      setGroupPending(groupId, true);
      try {
        if (!isConfigured) {
          const currentGroups = groupsRef.current;
          const currentGroup = currentGroups.find((group) => group.id === groupId);
          if (!currentGroup) {
            return { success: false, error: 'El grupo indicado no existe.' };
          }
          if (
            currentGroups.some(
              (group) =>
                group.id !== groupId &&
                group.name.toLowerCase() === trimmedName.toLowerCase()
            )
          ) {
            return { success: false, error: 'Ya existe otro grupo con ese nombre.' };
          }

          const now = new Date().toISOString();
          setGroups((previous) =>
            sortGroups(
              previous.map((group) =>
                group.id === groupId
                  ? {
                      ...group,
                      name: trimmedName,
                      color: color.trim(),
                      is_active: isActive,
                      updated_at: now,
                    }
                  : group
              )
            )
          );
          return { success: true };
        }

        const { error: rpcError } = await competitionDataService.updateGroup({
          groupId,
          name: trimmedName,
          color: color.trim(),
          isActive,
        });

        if (rpcError) return { success: false, error: rpcError.message };

        const competitionId = competitionRef.current?.id;
        if (competitionId) {
          try {
            await reloadGroups(competitionId);
          } catch (err) {
            setError(
              errorMessage(err, 'El grupo se actualizó, pero no se pudo recargar la lista.')
            );
          }
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo actualizar el grupo.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setGroupPending(groupId, false);
      }
    },
    [isConfigured, reloadGroups, setGroupPending]
  );

  const deleteGroup = useCallback<AdminScoreboardState['deleteGroup']>(
    async (groupId) => {
      if (!permissionsRef.current.canManageGroups) {
        return { success: false, error: 'Tu rol no tiene permiso para gestionar grupos.' };
      }

      const key = `group:${groupId}`;
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'El grupo ya tiene una operación en curso.' };
      }

      setGroupPending(groupId, true);
      try {
        if (!isConfigured) {
          const activeCompetition = competitionRef.current;
          if (!activeCompetition) {
            return { success: false, error: 'No hay una competencia activa.' };
          }
          const currentGroups = groupsRef.current;
          if (!currentGroups.some((group) => group.id === groupId)) {
            return { success: false, error: 'El grupo indicado no existe.' };
          }
          if (currentGroups.length <= activeCompetition.min_groups) {
            return {
              success: false,
              error: `No se puede eliminar: deben quedar al menos ${activeCompetition.min_groups} grupos.`,
            };
          }
          if (movementsRef.current.some((movement) => movement.group_id === groupId)) {
            return {
              success: false,
              error: 'No se puede eliminar el grupo porque tiene movimientos asociados.',
            };
          }

          setGroups((previous) => previous.filter((group) => group.id !== groupId));
          return { success: true };
        }

        const { error: rpcError } = await competitionDataService.deleteGroup({
          groupId,
        });

        if (rpcError) return { success: false, error: rpcError.message };

        const competitionId = competitionRef.current?.id;
        if (competitionId) {
          try {
            await reloadGroups(competitionId);
          } catch (err) {
            setError(
              errorMessage(err, 'El grupo se eliminó, pero no se pudo recargar la lista.')
            );
          }
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo eliminar el grupo.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setGroupPending(groupId, false);
      }
    },
    [isConfigured, reloadGroups, setGroupPending]
  );

  return {
    competition,
    groups,
    movements,
    profiles,
    status,
    isConnected: status === 'SUBSCRIBED',
    isLoading,
    error,
    refresh,
    recordScore,
    recordBulkScore,
    undoMovement,
    createGroup,
    updateGroup,
    deleteGroup,
    pendingGroupIds,
    pendingMovementIds,
    isBulkPending,
    isGroupMutationPending,
  };
}
