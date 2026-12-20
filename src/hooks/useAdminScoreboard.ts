import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CompetitionRow,
  CompetitionScoreResetRow,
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
import {
  readDemoScoreboardStore,
  subscribeDemoScoreboardStorage,
  writeDemoScoreboardStore,
  type DemoScoreboardStore,
  DEMO_COMPETITION_ID,
} from '@/utils';

const DEMO_OPERATOR_ID = 'demo-operator';

export interface AdminActionResult {
  success: boolean;
  error?: string;
}

export interface ResetScoresResult extends AdminActionResult {
  reset?: CompetitionScoreResetRow | null;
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
  reorderGroups: (groupIds: string[]) => Promise<AdminActionResult>;
  resetScores: () => Promise<ResetScoresResult>;
  clearScoreMovements: () => Promise<AdminActionResult>;
  pendingGroupIds: ReadonlySet<string>;
  pendingMovementIds: ReadonlySet<string>;
  isBulkPending: boolean;
  isGroupMutationPending: boolean;
  isOrderPending: boolean;
  isResetPending: boolean;
  isClearHistoryPending: boolean;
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
  return [movement, ...withoutCurrent].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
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
  const demoInitial = !isConfigured
    ? readDemoScoreboardStore()
    : null;

  const [competition, setCompetition] = useState<CompetitionRow | null>(() =>
    demoInitial ? demoInitial.competition : null
  );
  const [groups, setGroups] = useState<GroupRow[]>(() =>
    demoInitial ? sortGroups(demoInitial.groups) : []
  );
  const [movements, setMovements] = useState<ScoreMovementRow[]>(() =>
    demoInitial
      ? [...demoInitial.movements].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        )
      : []
  );
  const [profiles, setProfiles] = useState<ProfileRow[]>(() =>
    demoInitial ? demoInitial.profiles : []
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
  const [isOrderPending, setIsOrderPending] = useState(false);
  const [isResetPending, setIsResetPending] = useState(false);
  const [isClearHistoryPending, setIsClearHistoryPending] = useState(false);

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

  const reloadGroups = useCallback(async (competitionId: string) => {
    const loadedGroups = await competitionDataService.getGroups(competitionId);
    if (!mountedRef.current) return;
    setGroups(sortGroups(loadedGroups));
  }, []);

  const reloadGroupsAndMovements = useCallback(
    async (competitionId: string) => {
      const [loadedGroups, loadedMovements] = await Promise.all([
        competitionDataService.getGroups(competitionId),
        competitionDataService.getAllScoreMovements(competitionId),
      ]);
      if (!mountedRef.current) return;
      setGroups(sortGroups(loadedGroups));
      setMovements(loadedMovements);
    },
    []
  );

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
        competitionDataService.getAllScoreMovements(activeCompetition.id),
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
      const syncDemo = () => {
        const store = readDemoScoreboardStore();
        if (!mountedRef.current) return;
        const operatorProfile: ProfileRow = {
          id: DEMO_OPERATOR_ID,
          email: user?.email ?? 'operador@demo.local',
          full_name: user?.fullName ?? 'Operador demo',
          role,
          is_active: true,
          created_at: store.competition.created_at,
          updated_at: new Date().toISOString(),
        };
        setCompetition(store.competition);
        setGroups(sortGroups(store.groups));
        setMovements(
          [...store.movements].sort((a, b) =>
            b.created_at.localeCompare(a.created_at)
          )
        );
        setProfiles([
          ...store.profiles.filter((profile) => profile.id !== DEMO_OPERATOR_ID),
          operatorProfile,
        ]);
      };

      syncDemo();
      setIsLoading(false);
      const unsubscribers = [
        subscribeDemoScoreboardStorage(syncDemo),
        // El selector de rol demo cambia el operador mostrado en auditoría.
      ];
      return () => {
        mountedRef.current = false;
        unsubscribers.forEach((unsubscribe) => unsubscribe());
      };
    }

    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [isConfigured, loadData, role, user?.email, user?.fullName]);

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
    if (!isConfigured) {
      const store = readDemoScoreboardStore();
      setCompetition(store.competition);
      setGroups(sortGroups(store.groups));
      setMovements(
        [...store.movements].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        )
      );
      setProfiles(store.profiles);
      return;
    }
    await loadData();
  }, [isConfigured, loadData]);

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

  const reloadAllAfterMutation = useCallback(async () => {
    try {
      const activeCompetition = await competitionDataService.getActiveCompetition();
      if (mountedRef.current) setCompetition(activeCompetition);
      if (activeCompetition) {
        await reloadGroupsAndMovements(activeCompetition.id);
      }
    } catch (err) {
      setError(
        errorMessage(
          err,
          'La operación se guardó, pero no se pudo actualizar la vista.'
        )
      );
    }
  }, [reloadGroupsAndMovements]);

  const persistDemo = useCallback((store: DemoScoreboardStore) => {
    writeDemoScoreboardStore(store);
  }, []);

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
          const store = readDemoScoreboardStore();
          const currentGroup = store.groups.find((group) => group.id === groupId);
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
            score_epoch: store.competition.score_epoch,
            created_at: now,
          };
          persistDemo({
            ...store,
            groups: store.groups.map((group) =>
              group.id === groupId
                ? { ...group, score: group.score + pointsValidation.value!, updated_at: now }
                : group
            ),
            movements: [newMovement, ...store.movements],
          });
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
    [isConfigured, persistDemo, reloadAfterMutation, setGroupPending]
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
          const store = readDemoScoreboardStore();
          const activeGroups = store.groups.filter((group) => group.is_active);
          if (activeGroups.length === 0) {
            return { success: false, error: 'No hay grupos activos.' };
          }

          const now = new Date().toISOString();
          const normalizedReason = normalizeMovementReason(reason) ?? null;
          const newMovements: ScoreMovementRow[] = activeGroups.map((group) => ({
            id: makeDemoId('mov'),
            competition_id: DEMO_COMPETITION_ID,
            group_id: group.id,
            points: pointsValidation.value!,
            operation_type: 'bulk',
            reason: normalizedReason,
            created_by: DEMO_OPERATOR_ID,
            undone: false,
            undone_at: null,
            undone_by: null,
            related_movement_id: null,
            score_epoch: store.competition.score_epoch,
            created_at: now,
          }));

          persistDemo({
            ...store,
            groups: store.groups.map((group) =>
              group.is_active
                ? { ...group, score: group.score + pointsValidation.value!, updated_at: now }
                : group
            ),
            movements: [...newMovements, ...store.movements],
          });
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
    [isConfigured, persistDemo, reloadAfterMutation]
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
          const store = readDemoScoreboardStore();
          const target = store.movements.find(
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
          if ((target.score_epoch ?? 0) !== store.competition.score_epoch) {
            return {
              success: false,
              error:
                'El movimiento pertenece a una ronda reiniciada y ya no puede deshacerse.',
            };
          }

          const now = new Date().toISOString();
          persistDemo({
            ...store,
            movements: store.movements.map((movement) =>
              movement.id === movementId
                ? {
                    ...movement,
                    undone: true,
                    undone_at: now,
                    undone_by: DEMO_OPERATOR_ID,
                  }
                : movement
            ),
            groups: store.groups.map((group) =>
              group.id === target.group_id
                ? { ...group, score: group.score - target.points, updated_at: now }
                : group
            ),
          });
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
    [isConfigured, persistDemo, reloadAfterMutation, setMovementPending]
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
          const store = readDemoScoreboardStore();
          const currentGroups = store.groups;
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

          persistDemo({ ...store, groups: [...currentGroups, newGroup] });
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
    [isConfigured, persistDemo, reloadGroups]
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
          const store = readDemoScoreboardStore();
          const currentGroups = store.groups;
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
          persistDemo({
            ...store,
            groups: currentGroups.map((group) =>
              group.id === groupId
                ? {
                    ...group,
                    name: trimmedName,
                    color: color.trim(),
                    is_active: isActive,
                    updated_at: now,
                  }
                : group
            ),
          });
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
    [isConfigured, persistDemo, reloadGroups, setGroupPending]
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
          const store = readDemoScoreboardStore();
          const activeCompetition = store.competition;
          const currentGroups = store.groups;
          if (!currentGroups.some((group) => group.id === groupId)) {
            return { success: false, error: 'El grupo indicado no existe.' };
          }
          if (currentGroups.length <= activeCompetition.min_groups) {
            return {
              success: false,
              error: `No se puede eliminar: deben quedar al menos ${activeCompetition.min_groups} grupos.`,
            };
          }
          if (store.movements.some((movement) => movement.group_id === groupId)) {
            return {
              success: false,
              error: 'No se puede eliminar el grupo porque tiene movimientos asociados.',
            };
          }

          persistDemo({
            ...store,
            groups: currentGroups.filter((group) => group.id !== groupId),
          });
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
    [isConfigured, persistDemo, reloadGroups, setGroupPending]
  );

  const reorderGroups = useCallback<AdminScoreboardState['reorderGroups']>(
    async (groupIds) => {
      if (!permissionsRef.current.canManageGroups) {
        return { success: false, error: 'Tu rol no tiene permiso para ordenar grupos.' };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      const key = 'reorder-groups';
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'Ya se está guardando el orden de grupos.' };
      }

      setIsOrderPending(true);
      try {
        const currentIds = groupsRef.current.map((group) => group.id);
        const isExactPermutation =
          groupIds.length === currentIds.length &&
          new Set(groupIds).size === groupIds.length &&
          groupIds.every((id) => currentIds.includes(id));
        if (!isExactPermutation) {
          return {
            success: false,
            error: 'El orden debe incluir exactamente todos los grupos.',
          };
        }

        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          const orderMap = new Map(groupIds.map((id, index) => [id, index + 1]));
          persistDemo({
            ...store,
            groups: store.groups.map((group) => ({
              ...group,
              display_order: orderMap.get(group.id) ?? group.display_order,
              updated_at: new Date().toISOString(),
            })),
          });
          return { success: true };
        }

        const { data, error: rpcError } =
          await competitionDataService.reorderGroups({
            competitionId: activeCompetition.id,
            groupIds,
          });
        if (rpcError) return { success: false, error: rpcError.message };
        if (mountedRef.current) setGroups(sortGroups(data));
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo guardar el orden de grupos.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setIsOrderPending(false);
      }
    },
    [isConfigured, persistDemo]
  );

  const resetScores = useCallback<AdminScoreboardState['resetScores']>(
    async () => {
      if (!permissionsRef.current.canManageGroups) {
        return {
          success: false,
          error: 'Solo Admin y Superadmin pueden reiniciar las puntuaciones.',
        };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      const key = 'reset-scores';
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'Ya hay un reinicio de puntuaciones en curso.' };
      }

      setIsResetPending(true);
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          const now = new Date().toISOString();
          const previousSum = store.groups.reduce(
            (sum, group) => sum + group.score,
            0
          );
          const nextEpoch = store.competition.score_epoch + 1;
          const reset: CompetitionScoreResetRow = {
            id: makeDemoId('reset'),
            competition_id: DEMO_COMPETITION_ID,
            epoch_number: nextEpoch,
            reset_by: DEMO_OPERATOR_ID,
            reset_at: now,
            previous_score_sum: previousSum,
          };
          persistDemo({
            ...store,
            competition: {
              ...store.competition,
              score_epoch: nextEpoch,
              updated_at: now,
            },
            groups: store.groups.map((group) => ({
              ...group,
              score: 0,
              updated_at: now,
            })),
            resets: [reset, ...store.resets],
          });
          return { success: true, reset };
        }

        const { data, error: rpcError } =
          await competitionDataService.resetScores({
            competitionId: activeCompetition.id,
          });
        if (rpcError) return { success: false, error: rpcError.message };
        await reloadAllAfterMutation();
        return { success: true, reset: data };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudieron reiniciar las puntuaciones.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setIsResetPending(false);
      }
    },
    [isConfigured, persistDemo, reloadAllAfterMutation]
  );

  const clearScoreMovements = useCallback<
    AdminScoreboardState['clearScoreMovements']
  >(
    async () => {
      if (!permissionsRef.current.canClearHistory) {
        return {
          success: false,
          error: 'Solo Superadmin puede borrar el historial completo de movimientos.',
        };
      }

      const activeCompetition = competitionRef.current;
      if (!activeCompetition) {
        return { success: false, error: 'No hay una competencia activa.' };
      }

      const key = 'clear-score-movements';
      if (!trackerRef.current.tryStart(key)) {
        return { success: false, error: 'Ya hay una operación de borrado en curso.' };
      }

      setIsClearHistoryPending(true);
      try {
        if (!isConfigured) {
          const store = readDemoScoreboardStore();
          persistDemo({
            ...store,
            movements: [],
          });
          return { success: true };
        }

        const { error: rpcError } =
          await competitionDataService.clearScoreMovements({
            competitionId: activeCompetition.id,
          });
        if (rpcError) return { success: false, error: rpcError.message };
        await reloadAllAfterMutation();
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: errorMessage(err, 'No se pudo borrar el historial de movimientos.'),
        };
      } finally {
        trackerRef.current.finish(key);
        setIsClearHistoryPending(false);
      }
    },
    [isConfigured, persistDemo, reloadAllAfterMutation]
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
    reorderGroups,
    resetScores,
    clearScoreMovements,
    pendingGroupIds,
    pendingMovementIds,
    isBulkPending,
    isGroupMutationPending,
    isOrderPending,
    isResetPending,
    isClearHistoryPending,
  };
}
