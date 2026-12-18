import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  onSave: (payload: {
    groupId: string;
    name: string;
    color: string;
    isActive: boolean;
  }) => Promise<AdminActionResult>;
  onToggle: (group: GroupRow) => Promise<AdminActionResult>;
  onRequestDelete: (group: GroupRow) => void;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const GroupEditorCard: React.FC<GroupEditorCardProps> = ({
  group,
  canManage,
  isPending,
  onSave,
  onToggle,
  onRequestDelete,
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
    <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 flex flex-col gap-3 relative overflow-hidden">
      <div
        className="absolute left-0 top-0 bottom-0 w-2"
        style={{ backgroundColor: color }}
      />

      <div className="flex items-center justify-between gap-2 pl-2">
        <Badge variant={group.is_active ? 'success' : 'default'}>
          {group.is_active ? 'Activo' : 'Inactivo'}
        </Badge>
        <span className="text-[11px] text-slate-500">
          Orden #{group.display_order}
        </span>
      </div>

      <form onSubmit={handleSave} className="pl-2 space-y-3">
        <div>
          <label
            htmlFor={`group-name-${group.id}`}
            className="text-[11px] text-slate-400 font-medium block mb-1"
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
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
          />
        </div>

        <div>
          <span className="text-[11px] text-slate-400 font-medium block mb-1.5">
            Color representativo
          </span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={HEX_COLOR.test(color) ? color : '#6366f1'}
              disabled={disabled}
              onChange={(event) => setColor(event.target.value)}
              className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer disabled:opacity-50"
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
              className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
            />
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_GROUP_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => setColor(preset)}
                  className="w-5 h-5 rounded-full border border-white/20 transition-transform hover:scale-125 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{ backgroundColor: preset }}
                  title={`Seleccionar color ${preset}`}
                  aria-label={`Seleccionar color ${preset}`}
                />
              ))}
            </div>
          </div>
        </div>

        {localError && (
          <p role="alert" className="text-[11px] text-rose-300 font-medium">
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
              disabled={disabled}
              onClick={() => onRequestDelete(group)}
              className="text-rose-300 hover:text-rose-200 hover:bg-rose-950/40"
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
    pendingGroupIds,
    isGroupMutationPending,
  } = useAdminScoreboard();

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(DEFAULT_GROUP_COLORS[0]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GroupRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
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

  const isDeleting = Boolean(
    deleteTarget && pendingGroupIds.has(deleteTarget.id)
  );

  const countVariant =
    groups.length >= minGroups && groups.length <= maxGroups ? 'success' : 'warning';

  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-950 text-indigo-300 border border-indigo-800">
              Configuración
            </span>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured ? status : 'Modo demo local'}
            </Badge>
            <Badge variant={countVariant}>
              {groups.length} de {maxGroups} grupos
            </Badge>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Grupos de la Competencia
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Crea, renombra, cambia el color, activa o elimina grupos. Deben quedar entre{' '}
            {minGroups} y {maxGroups} grupos.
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
        <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-800/70 text-amber-200 text-xs">
          Tu rol <strong>{role}</strong> no puede gestionar grupos. Los campos están en solo
          lectura.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs font-semibold ${
            feedback.type === 'error'
              ? 'bg-rose-950/70 border-rose-800 text-rose-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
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
          <div role="alert" className="p-4 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-sm">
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
            <div role="alert" className="p-3 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-xs">
              {error}
            </div>
          )}

          {canManage && (
            <Card className="space-y-4">
              <div>
                <h3 className="text-base font-bold text-white">Crear nuevo grupo</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Se agrega al final del orden de visualización; el máximo es {maxGroups}.
                </p>
              </div>

              <form
                onSubmit={handleCreate}
                className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-3 items-end"
              >
                <div>
                  <label
                    htmlFor="new-group-name"
                    className="block text-[11px] font-semibold text-slate-400 mb-1"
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
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Color
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={HEX_COLOR.test(newColor) ? newColor : '#6366f1'}
                      disabled={isGroupMutationPending || groups.length >= maxGroups}
                      onChange={(event) => setNewColor(event.target.value)}
                      className="w-9 h-9 rounded-lg bg-transparent border-0 cursor-pointer disabled:opacity-50"
                      title="Elegir color"
                      aria-label="Color del nuevo grupo"
                    />
                    <div className="flex gap-1.5">
                      {DEFAULT_GROUP_COLORS.slice(0, 6).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={isGroupMutationPending || groups.length >= maxGroups}
                          onClick={() => setNewColor(preset)}
                          className="w-5 h-5 rounded-full border border-white/20 hover:scale-125 transition-transform cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
                <p className="text-[11px] text-amber-300">
                  Se alcanzó el máximo de {maxGroups} grupos. Elimina uno para crear otro.
                </p>
              )}

              {createError && (
                <p role="alert" className="text-xs text-rose-300 font-medium">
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {groups.map((group) => (
                <GroupEditorCard
                  key={group.id}
                  group={group}
                  canManage={canManage}
                  isPending={pendingGroupIds.has(group.id)}
                  onSave={handleSaveGroup}
                  onToggle={handleToggleGroup}
                  onRequestDelete={(target) => {
                    setDeleteTarget(target);
                    setDeleteError(null);
                  }}
                />
              ))}
            </div>
          )}

          <Card className="space-y-3">
            <h3 className="font-bold text-white">Roles y permisos sobre grupos</h3>
            <ul className="space-y-2 text-xs">
              {USER_ROLES.map((roleName) => (
                <li
                  key={roleName}
                  className="flex items-center justify-between gap-3 p-2 rounded-lg bg-slate-800/40 border border-slate-800"
                >
                  <span className="font-semibold text-slate-200">{roleName}</span>
                  <span className="text-slate-400 text-right">
                    {roleName === 'Superadmin' || roleName === 'Admin'
                      ? 'Puede crear, editar, activar y eliminar grupos'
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
            <p className="text-xs text-slate-300">
              ¿Eliminar el grupo <strong className="text-white">{deleteTarget.name}</strong>?
              Solo se permite si quedan al menos {minGroups} grupos y no existen movimientos ni
              resultados asociados.
            </p>
            {deleteError && (
              <p role="alert" className="text-xs text-rose-300 font-medium">
                {deleteError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
