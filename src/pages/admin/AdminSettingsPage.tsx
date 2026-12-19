import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GroupRow } from '@/types/database';
import {
  Card,
  Badge,
  Button,
  Modal,
  EmptyState,
  LoadingScreen,
} from '@/components/common';
import {
  GROUP_CONSTRAINTS,
  DEFAULT_GROUP_COLORS,
  USER_ROLES,
} from '@/utils';
import { getOrderedGroups, moveGroupInOrder } from '@/domain/display';
import { useAdminScoreboard, useAuth } from '@/hooks';
import type { AdminActionResult } from '@/hooks';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

interface GroupEditorCardProps {
  group: GroupRow;
  canManage: boolean;
  isPending: boolean;
  isOrderPending: boolean;
  isFirst: boolean;
  isLast: boolean;
  onSave: (payload: {
    groupId: string;
    name: string;
    color: string;
    isActive: boolean;
  }) => Promise<AdminActionResult>;
  onToggle: (group: GroupRow) => Promise<AdminActionResult>;
  onRequestDelete: (group: GroupRow) => void;
  onMove: (groupId: string, direction: 'up' | 'down') => void;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const GroupEditorCard: React.FC<GroupEditorCardProps> = ({
  group,
  canManage,
  isPending,
  isOrderPending,
  isFirst,
  isLast,
  onSave,
  onToggle,
  onRequestDelete,
  onMove,
}) => {
  const [name, setName] = useState(group.name);
  const [color, setColor] = useState(group.color);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName(group.name);
    setColor(group.color);
    setLocalError(null);
  }, [group.id, group.name, group.color, group.updated_at]);

  const trimmedName = name.trim();
  const hasChanges = trimmedName !== group.name || color !== group.color;
  const disabled = !canManage || isPending;

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trimmedName || trimmedName.length > 80) {
      setLocalError('El nombre es obligatorio y no puede superar 80 caracteres.');
      return;
    }
    if (!HEX_COLOR.test(color)) {
      setLocalError('El color debe tener formato hexadecimal #RRGGBB.');
      return;
    }

    setLocalError(null);
    const result = await onSave({
      groupId: group.id,
      name: trimmedName,
      color,
      isActive: group.is_active,
    });
    if (!result.success) {
      setLocalError(result.error ?? 'No se pudo actualizar el grupo.');
    }
  };

  const handleToggle = async () => {
    setLocalError(null);
    const result = await onToggle(group);
    if (!result.success) {
      setLocalError(result.error ?? 'No se pudo cambiar el estado del grupo.');
    }
  };

  return (
    <div className="relative flex flex-col gap-3 overflow-hidden rounded-xl border border-line bg-bg/60 p-4">
      <div
        className="absolute left-0 top-0 bottom-0 w-2"
        style={{ backgroundColor: color }}
      />

      <div className="flex items-center justify-between gap-2 pl-2">
        <Badge variant={group.is_active ? 'success' : 'default'}>
          {group.is_active ? 'Activo' : 'Inactivo'}
        </Badge>
        <span className="text-[11px] text-muted">
          Orden #{group.display_order}
        </span>
      </div>

      <form onSubmit={handleSave} className="space-y-3 pl-2">
        <div>
          <label
            htmlFor={`group-name-${group.id}`}
            className="mb-1 block text-[11px] font-medium text-muted"
          >
            Nombre del grupo
          </label>
          <input
            id={`group-name-${group.id}`}
            type="text"
            value={name}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => setName(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-ink focus:outline-none focus:ring-1 focus:ring-arena disabled:opacity-60"
          />
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-medium text-muted">
            Color representativo
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={HEX_COLOR.test(color) ? color : '#739099'}
              disabled={disabled}
              onChange={(event) => setColor(event.target.value)}
              className="h-9 w-9 cursor-pointer rounded-lg border-0 bg-transparent disabled:opacity-50"
              title="Elegir color personalizado"
              aria-label={`Color personalizado de ${group.name}`}
            />
            <input
              type="text"
              value={color}
              disabled={disabled}
              maxLength={7}
              onChange={(event) => setColor(event.target.value)}
              aria-label={`Código hexadecimal de color de ${group.name}`}
              className="min-h-11 w-24 rounded-xl border border-line bg-surface px-2 py-1 font-mono text-[11px] text-ink focus:outline-none focus:ring-1 focus:ring-arena disabled:opacity-60"
            />
            <div className="flex flex-wrap gap-2">
              {DEFAULT_GROUP_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => setColor(preset)}
                  className="h-7 w-7 cursor-pointer rounded-full border border-line transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ backgroundColor: preset }}
                  title={`Seleccionar color ${preset}`}
                  aria-label={`Seleccionar color ${preset}`}
                />
              ))}
            </div>
          </div>
        </div>

        {localError && (
          <p role="alert" className="text-[11px] font-medium text-terracota">
            {localError}
          </p>
        )}

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" size="sm" disabled={disabled || !hasChanges}>
              {isPending ? 'Guardando...' : 'Guardar cambios'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => void handleToggle()}
            >
              {group.is_active ? 'Desactivar' : 'Activar'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || isOrderPending || isFirst}
              onClick={() => onMove(group.id, 'up')}
              title="Subir en el orden de proyección"
            >
              ↑ Subir
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || isOrderPending || isLast}
              onClick={() => onMove(group.id, 'down')}
              title="Bajar en el orden de proyección"
            >
              ↓ Bajar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onRequestDelete(group)}
              className="text-terracota hover:bg-terracota/15 hover:text-terracota"
            >
              Eliminar
            </Button>
          </div>
        )}
      </form>
    </div>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { role, permissions, isConfigured } = useAuth();
  const {
    competition,
    groups,
    status,
    isLoading,
    error,
    refresh,
    createGroup,
    updateGroup,
    deleteGroup,
    reorderGroups,
    resetScores,
    pendingGroupIds,
    isGroupMutationPending,
    isOrderPending,
    isResetPending,
  } = useAdminScoreboard();

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(DEFAULT_GROUP_COLORS[0]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GroupRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = useCallback((next: Feedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 4500);
  }, []);

  const minGroups = competition?.min_groups ?? GROUP_CONSTRAINTS.MIN_GROUPS;
  const maxGroups = competition?.max_groups ?? GROUP_CONSTRAINTS.MAX_GROUPS;
  const canManage = permissions.canManageGroups;

  const orderedGroups = useMemo(() => getOrderedGroups(groups), [groups]);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name || name.length > 80) {
      setCreateError('El nombre es obligatorio y no puede superar 80 caracteres.');
      return;
    }
    if (!HEX_COLOR.test(newColor)) {
      setCreateError('Selecciona un color hexadecimal válido.');
      return;
    }
    if (groups.some((group) => group.name.toLowerCase() === name.toLowerCase())) {
      setCreateError('Ya existe un grupo con ese nombre.');
      return;
    }
    if (groups.length >= maxGroups) {
      setCreateError(`No se pueden crear más de ${maxGroups} grupos.`);
      return;
    }

    setCreateError(null);
    const result = await createGroup({ name, color: newColor });
    if (result.success) {
      setNewName('');
      showFeedback({ type: 'success', message: `Grupo "${name}" creado.` });
    } else {
      setCreateError(result.error ?? 'No se pudo crear el grupo.');
    }
  };

  const handleSaveGroup: GroupEditorCardProps['onSave'] = async (payload) => {
    const result = await updateGroup(payload);
    if (result.success) {
      showFeedback({ type: 'success', message: 'Grupo actualizado.' });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo actualizar el grupo.',
      });
    }
    return result;
  };

  const handleToggleGroup = async (group: GroupRow) => {
    const result = await updateGroup({
      groupId: group.id,
      name: group.name,
      color: group.color,
      isActive: !group.is_active,
    });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `Grupo "${group.name}" ${group.is_active ? 'desactivado' : 'activado'}.`,
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo cambiar el estado del grupo.',
      });
    }
    return result;
  };

  const handleMoveGroup = async (groupId: string, direction: 'up' | 'down') => {
    const nextGroups = moveGroupInOrder(groups, groupId, direction);
    const nextIds = nextGroups.map((group) => group.id);
    const currentIds = orderedGroups.map((group) => group.id);
    if (nextIds.join('|') === currentIds.join('|')) return;

    const result = await reorderGroups(nextIds);
    if (result.success) {
      showFeedback({
        type: 'success',
        message: 'Orden de proyección actualizado.',
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo actualizar el orden.',
      });
    }
  };

  const closeDeleteModal = () => {
    if (deleteTarget && pendingGroupIds.has(deleteTarget.id)) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const target = deleteTarget;
    const result = await deleteGroup(target.id);
    if (result.success) {
      showFeedback({ type: 'success', message: `Grupo "${target.name}" eliminado.` });
      setDeleteTarget(null);
    } else {
      setDeleteError(result.error ?? 'No se pudo eliminar el grupo.');
    }
  };

  const closeResetModal = () => {
    if (isResetPending) return;
    setResetConfirmOpen(false);
    setResetError(null);
  };

  const confirmReset = async () => {
    setResetError(null);
    const result = await resetScores();
    if (result.success) {
      setResetConfirmOpen(false);
      showFeedback({
        type: 'success',
        message:
          'Puntuaciones reiniciadas a 0. La auditoría se conserva y los movimientos anteriores dejan de contar en las franjas.',
      });
    } else {
      setResetError(result.error ?? 'No se pudieron reiniciar las puntuaciones.');
    }
  };

  const isDeleting = Boolean(deleteTarget && pendingGroupIds.has(deleteTarget.id));
  const countVariant =
    groups.length >= minGroups && groups.length <= maxGroups ? 'success' : 'warning';

  return (
    <div className="max-w-6xl space-y-6 sm:space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-2 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Configuración</Badge>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured ? status : 'Modo demo local'}
            </Badge>
            <Badge variant={countVariant}>
              {groups.length} de {maxGroups} grupos
            </Badge>
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Grupos de la Competencia
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            Crea, renombra, cambia el color, ordena para la proyección, activa o
            elimina grupos. Deben quedar entre {minGroups} y {maxGroups} grupos.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void refresh()}
          disabled={isLoading}
        >
          {isLoading ? 'Actualizando...' : 'Actualizar'}
        </Button>
      </div>

      {!canManage && (
        <div className="rounded-xl border border-arena/50 bg-arena/10 p-3.5 text-xs text-muted">
          Tu rol <strong className="text-ink">{role}</strong> no puede gestionar
          grupos. Los campos están en solo lectura.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-xs font-semibold ${
            feedback.type === 'error'
              ? 'border-terracota/60 bg-terracota/15 text-ink'
              : 'border-salvia/50 bg-salvia/15 text-ink'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {isLoading ? (
        <LoadingScreen
          message="Cargando configuración de grupos..."
          submessage="Consultando grupos de la competencia activa"
        />
      ) : error && !competition ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-xl border border-terracota/50 bg-terracota/15 p-4 text-sm text-ink"
          >
            {error}
          </div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Reintentar
          </Button>
        </div>
      ) : !competition ? (
        <EmptyState
          title="No hay competencia activa"
          description="Activa una competencia en Supabase para gestionar sus grupos."
          actionLabel="Recargar"
          onAction={() => void refresh()}
        />
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-arena/50 bg-arena/10 p-3 text-xs text-muted"
            >
              {error}
            </div>
          )}

          {canManage && (
            <Card className="space-y-4">
              <div>
                <h3 className="text-base font-bold text-ink">Crear nuevo grupo</h3>
                <p className="mt-0.5 text-xs text-muted">
                  Se agrega al final del orden de visualización; el máximo es {maxGroups}.
                </p>
              </div>

              <form
                onSubmit={handleCreate}
                className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_auto]"
              >
                <div>
                  <label
                    htmlFor="new-group-name"
                    className="mb-1 block text-[11px] font-semibold text-muted"
                  >
                    Nombre
                  </label>
                  <input
                    id="new-group-name"
                    type="text"
                    value={newName}
                    maxLength={80}
                    disabled={isGroupMutationPending || groups.length >= maxGroups}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Ej. Guardianes del Alba"
                    className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 py-2 text-xs font-semibold text-ink placeholder:text-muted/60 focus:outline-none focus:ring-1 focus:ring-arena disabled:opacity-50"
                  />
                </div>

                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-muted">
                    Color
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={HEX_COLOR.test(newColor) ? newColor : '#739099'}
                      disabled={isGroupMutationPending || groups.length >= maxGroups}
                      onChange={(event) => setNewColor(event.target.value)}
                      className="h-11 w-11 cursor-pointer rounded-lg border-0 bg-transparent disabled:opacity-50"
                      title="Elegir color"
                      aria-label="Color del nuevo grupo"
                    />
                    <div className="flex gap-2">
                      {DEFAULT_GROUP_COLORS.slice(0, 6).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={isGroupMutationPending || groups.length >= maxGroups}
                          onClick={() => setNewColor(preset)}
                          className="h-7 w-7 cursor-pointer rounded-full border border-line transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-40"
                          style={{ backgroundColor: preset }}
                          title={preset}
                          aria-label={`Color ${preset}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={
                    isGroupMutationPending ||
                    groups.length >= maxGroups ||
                    newName.trim().length === 0
                  }
                >
                  {isGroupMutationPending ? 'Creando...' : 'Crear grupo'}
                </Button>
              </form>

              {groups.length >= maxGroups && (
                <p className="text-[11px] text-arena">
                  Se alcanzó el máximo de {maxGroups} grupos. Elimina uno para crear otro.
                </p>
              )}

              {createError && (
                <p role="alert" className="text-xs font-medium text-terracota">
                  {createError}
                </p>
              )}
            </Card>
          )}

          {groups.length === 0 ? (
            <EmptyState
              title="No hay grupos configurados"
              description={`Crea entre ${minGroups} y ${maxGroups} grupos para habilitar la puntuación.`}
            />
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-bold text-ink">Orden y configuración</h3>
                <p className="text-xs text-muted">
                  El orden de visualización en <code>/display</code> es fijo y configurable
                  con Subir/Bajar. Nunca se reordena por puntos. · Ronda actual:{' '}
                  <span className="font-mono text-ink">{competition.score_epoch}</span>
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {orderedGroups.map((group, index) => (
                  <GroupEditorCard
                    key={group.id}
                    group={group}
                    canManage={canManage}
                    isPending={pendingGroupIds.has(group.id)}
                    isOrderPending={isOrderPending}
                    isFirst={index === 0}
                    isLast={index === orderedGroups.length - 1}
                    onSave={handleSaveGroup}
                    onToggle={handleToggleGroup}
                    onMove={(groupId, direction) =>
                      void handleMoveGroup(groupId, direction)
                    }
                    onRequestDelete={(target) => {
                      setDeleteTarget(target);
                      setDeleteError(null);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {canManage && (
            <Card className="space-y-3 border-terracota/40">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-ink">
                    Reiniciar puntuaciones
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Deja todos los grupos en 0 y abre una nueva ronda. La auditoría y
                    el historial se conservan; los movimientos anteriores dejan de
                    contar en las franjas de <code>/display</code>, no pueden
                    deshacerse y las publicaciones existentes no se alteran.
                  </p>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={isResetPending}
                  onClick={() => {
                    setResetError(null);
                    setResetConfirmOpen(true);
                  }}
                >
                  Reiniciar puntuaciones
                </Button>
              </div>
            </Card>
          )}

          <Card className="space-y-3">
            <h3 className="font-bold text-ink">Roles y permisos sobre grupos</h3>
            <ul className="space-y-2 text-xs">
              {USER_ROLES.map((roleName) => (
                <li
                  key={roleName}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2/60 p-2"
                >
                  <span className="font-semibold text-ink">{roleName}</span>
                  <span className="text-right text-muted">
                    {roleName === 'Superadmin' || roleName === 'Admin'
                      ? 'Puede crear, editar, ordenar, activar, eliminar y reiniciar'
                      : 'Solo lectura de grupos'}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={closeDeleteModal}
        title="Eliminar grupo"
        description="Esta acción no se puede deshacer y será rechazada si el grupo tiene historial asociado."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeDeleteModal}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void confirmDelete()}
              disabled={isDeleting}
            >
              {isDeleting ? 'Eliminando...' : 'Sí, eliminar grupo'}
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-3">
            <p className="text-xs text-muted">
              ¿Eliminar el grupo <strong className="text-ink">{deleteTarget.name}</strong>?
              Solo se permite si quedan al menos {minGroups} grupos y no existen
              movimientos ni resultados asociados.
            </p>
            {deleteError && (
              <p role="alert" className="text-xs font-medium text-terracota">
                {deleteError}
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={resetConfirmOpen}
        onClose={closeResetModal}
        title="Reiniciar puntuaciones"
        description="Los grupos quedarán en 0. La auditoría se conserva."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeResetModal}
              disabled={isResetPending}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void confirmReset()}
              disabled={isResetPending}
            >
              {isResetPending ? 'Reiniciando...' : 'Sí, reiniciar puntuaciones'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-muted">
          <div className="space-y-1.5 rounded-xl border border-terracota/45 bg-terracota/10 p-3">
            <p>
              Se pondrán los puntajes de los {groups.length} grupos en 0 y se abrirá
              una nueva ronda de puntuación.
            </p>
            <p>
              Los movimientos anteriores permanecen en la auditoría, pero dejan de
              contar para las franjas de <code>/display</code> y no podrán deshacerse.
            </p>
            <p>
              Las publicaciones oficiales ya emitidas no se modifican.
            </p>
          </div>
          {resetError && (
            <p role="alert" className="font-semibold text-terracota">
              {resetError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
