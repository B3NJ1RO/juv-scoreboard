import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { GroupRow, ScoreMovementRow } from '@/types/database';
import {
  StatCard,
  LoadingScreen,
  EmptyState,
  Modal,
  Button,
  Badge,
} from '@/components/common';
import {
  GroupCardAdmin,
  HistoryFeedAdmin,
  BulkActionPanel,
} from '@/components/admin';
import { useAdminScoreboard, useAuth } from '@/hooks';
import {
  MAX_MOVEMENT_REASON_LENGTH,
  parseScoreInput,
  validateMovementReason,
} from '@/domain/scoring';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

interface UndoTarget {
  entry: ScoreMovementRow;
  groupName: string;
}

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { role, permissions, isConfigured } = useAuth();
  const {
    competition,
    groups,
    movements,
    profiles,
    status,
    isLoading,
    error,
    refresh,
    recordScore,
    recordBulkScore,
    undoMovement,
    pendingGroupIds,
    pendingMovementIds,
    isBulkPending,
  } = useAdminScoreboard();

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  const [customGroup, setCustomGroup] = useState<GroupRow | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const [undoTarget, setUndoTarget] = useState<UndoTarget | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);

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

  const activeGroups = groups.filter((group) => group.is_active);

  const formatGroupDelta = (delta: number): string =>
    `${delta > 0 ? '+' : ''}${delta} pts`;

  const handleQuickAction = async (groupId: string, delta: number) => {
    const group = groups.find((item) => item.id === groupId);
    const result = await recordScore({
      groupId,
      points: delta,
      operationType: 'quick',
    });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `${formatGroupDelta(delta)} registrados en ${group?.name ?? 'el grupo'}.`,
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo registrar el movimiento.',
      });
    }
  };

  const openCustomModal = (group: GroupRow) => {
    setCustomGroup(group);
    setCustomAmount('');
    setCustomNote('');
    setCustomError(null);
  };

  const closeCustomModal = () => {
    if (customGroup && pendingGroupIds.has(customGroup.id)) return;
    setCustomGroup(null);
    setCustomError(null);
  };

  const handleCustomSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customGroup) return;

    const validation = parseScoreInput(customAmount);
    if (!validation.valid || validation.value === null) {
      setCustomError(validation.error ?? 'Cantidad inválida.');
      return;
    }
    const reasonError = validateMovementReason(customNote);
    if (reasonError) {
      setCustomError(reasonError);
      return;
    }

    const result = await recordScore({
      groupId: customGroup.id,
      points: validation.value,
      operationType: 'custom',
      reason: customNote,
    });

    if (result.success) {
      showFeedback({
        type: 'success',
        message: `${formatGroupDelta(validation.value)} registrados en ${customGroup.name}.`,
      });
      setCustomGroup(null);
      setCustomError(null);
    } else {
      setCustomError(result.error ?? 'No se pudo registrar el movimiento.');
    }
  };

  const handleBulkPoints = async (delta: number, reason?: string) => {
    const result = await recordBulkScore({ points: delta, reason });
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `${formatGroupDelta(delta)} aplicados a todos los grupos activos.`,
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo aplicar la puntuación global.',
      });
    }
  };

  const openUndoModal = (entry: ScoreMovementRow, groupName: string) => {
    setUndoTarget({ entry, groupName });
    setUndoError(null);
  };

  const closeUndoModal = () => {
    if (undoTarget && pendingMovementIds.has(undoTarget.entry.id)) return;
    setUndoTarget(null);
    setUndoError(null);
  };

  const handleConfirmUndo = async () => {
    if (!undoTarget) return;
    setUndoError(null);
    const result = await undoMovement(undoTarget.entry.id);
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `Movimiento de ${formatGroupDelta(undoTarget.entry.points)} revertido en ${undoTarget.groupName}.`,
      });
      setUndoTarget(null);
    } else {
      setUndoError(result.error ?? 'No se pudo deshacer el movimiento.');
    }
  };

  const isUndoing = Boolean(
    undoTarget && pendingMovementIds.has(undoTarget.entry.id)
  );
  const isCustomPending = Boolean(
    customGroup && pendingGroupIds.has(customGroup.id)
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-950 text-indigo-300 border border-indigo-800">
              Panel Administrativo
            </span>
            <Badge variant={isConfigured ? (status === 'SUBSCRIBED' ? 'success' : 'warning') : 'default'}>
              {isConfigured
                ? status === 'SUBSCRIBED'
                  ? 'Realtime conectado'
                  : status
                : 'Modo demo local'}
            </Badge>
            <span className="text-xs text-slate-400">Rol: {role}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Control de Puntuación
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            {competition
              ? `${competition.name} · registro y reversión de movimientos en tiempo real.`
              : 'Selecciona una competencia activa para operar.'}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void refresh()}
          disabled={isLoading}
        >
          {isLoading ? 'Actualizando...' : 'Actualizar datos'}
        </Button>
      </div>

      {!permissions.canRecordPoints && (
        <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-800/70 text-amber-200 text-xs">
          Tu rol <strong>{role}</strong> no puede registrar puntos. La vista permanece en solo
          lectura y las acciones de escritura están deshabilitadas.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'error'
              ? 'bg-rose-950/70 border-rose-800 text-rose-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 text-xs"
            aria-label="Cerrar aviso"
          >
            Cerrar
          </button>
        </div>
      )}

      {isLoading ? (
        <LoadingScreen
          message="Cargando panel de control..."
          submessage="Consultando competencia activa, grupos, movimientos y operadores"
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
          description="Activa una competencia en Supabase para habilitar el panel de puntuación."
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

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Grupos activos"
              value={`${activeGroups.length}/${groups.length}`}
              subtext="Disponibles para puntuar"
              icon="G"
              accentColor="#6366f1"
            />
            <StatCard
              title="Movimientos"
              value={movements.length}
              subtext="Historial reciente cargado"
              icon="M"
              accentColor="#ec4899"
            />
            <StatCard
              title="Operador"
              value={role}
              subtext={permissions.canRecordPoints ? 'Puede registrar puntos' : 'Solo lectura'}
              icon="R"
              accentColor="#3b82f6"
            />
            <StatCard
              title="Sincronización"
              value={isConfigured ? (status === 'SUBSCRIBED' ? 'En vivo' : 'Pendiente') : 'Local'}
              subtext={isConfigured ? 'Supabase Realtime' : 'Datos de demostración'}
              icon="S"
              accentColor="#22c55e"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-white">Grupos activos</h3>
                  <p className="text-xs text-slate-400">
                    Acciones rápidas de ±10, ±50, ±100 o cantidad personalizada.
                  </p>
                </div>
                <span className="text-xs text-slate-500 font-mono">
                  {activeGroups.length} activos
                </span>
              </div>

              {activeGroups.length === 0 ? (
                <EmptyState
                  title="No hay grupos activos"
                  description="Activa al menos un grupo o crea uno nuevo desde la configuración de grupos."
                  actionLabel="Ir a configuración de grupos"
                  onAction={() => navigate('/admin/settings')}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activeGroups.map((group) => (
                    <GroupCardAdmin
                      key={group.id}
                      group={group}
                      canScore={permissions.canRecordPoints}
                      isPending={pendingGroupIds.has(group.id)}
                      onQuickAction={(groupId, delta) => void handleQuickAction(groupId, delta)}
                      onCustomAction={openCustomModal}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-6">
              <BulkActionPanel
                canRecord={permissions.canRecordPoints}
                isPending={isBulkPending}
                onBulkPoints={(delta, reason) => void handleBulkPoints(delta, reason)}
              />

              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div>
                    <h4 className="text-sm font-bold text-white">Movimientos recientes</h4>
                    <p className="text-xs text-slate-400">
                      Operador, hora y reversión segura
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                    Últimos {Math.min(movements.length, 6)}
                  </span>
                </div>

                <HistoryFeedAdmin
                  entries={movements}
                  groups={groups}
                  profiles={profiles}
                  canUndo={permissions.canUndoMovements}
                  pendingMovementIds={pendingMovementIds}
                  onUndoClick={openUndoModal}
                  maxItems={6}
                />
              </div>
            </div>
          </div>
        </>
      )}

      <Modal
        isOpen={Boolean(customGroup)}
        onClose={closeCustomModal}
        title="Puntos personalizados"
        description={
          customGroup
            ? `Grupo: ${customGroup.name}`
            : 'Cantidad positiva o negativa'
        }
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeCustomModal}
              disabled={isCustomPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="custom-score-form"
              size="sm"
              disabled={isCustomPending}
            >
              {isCustomPending ? 'Guardando...' : 'Guardar movimiento'}
            </Button>
          </>
        }
      >
        <form id="custom-score-form" onSubmit={handleCustomSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="custom-score-amount"
              className="block text-xs font-semibold text-slate-400 mb-1.5"
            >
              Cantidad de puntos (puede ser negativa)
            </label>
            <input
              id="custom-score-amount"
              type="text"
              inputMode="numeric"
              value={customAmount}
              onChange={(event) => setCustomAmount(event.target.value)}
              disabled={isCustomPending}
              placeholder="Ej. 25 o -40"
              autoFocus
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="custom-score-note"
              className="block text-xs font-semibold text-slate-400 mb-1.5"
            >
              Nota personalizada (opcional)
            </label>
            <textarea
              id="custom-score-note"
              value={customNote}
              onChange={(event) => setCustomNote(event.target.value)}
              disabled={isCustomPending}
              maxLength={MAX_MOVEMENT_REASON_LENGTH}
              rows={2}
              placeholder="No es obligatoria"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50 resize-none"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {customNote.length}/{MAX_MOVEMENT_REASON_LENGTH} caracteres
            </p>
          </div>

          {customError && (
            <p role="alert" className="text-xs text-rose-300 font-medium">
              {customError}
            </p>
          )}
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(undoTarget)}
        onClose={closeUndoModal}
        title="Confirmar reversión"
        description="El movimiento original se conservará como auditoría y el puntaje se ajustará automáticamente."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeUndoModal}
              disabled={isUndoing}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleConfirmUndo()}
              disabled={isUndoing}
            >
              {isUndoing ? 'Revirtiendo...' : 'Sí, deshacer movimiento'}
            </Button>
          </>
        }
      >
        {undoTarget && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Grupo:</span>
                <span className="font-bold text-white">{undoTarget.groupName}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Puntos del movimiento:</span>
                <span className="font-mono font-bold text-indigo-300">
                  {formatGroupDelta(undoTarget.entry.points)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Nota:</span>
                <span className="text-slate-300 text-right">
                  {undoTarget.entry.reason || 'Sin nota'}
                </span>
              </div>
            </div>

            {undoError && (
              <p role="alert" className="text-xs text-rose-300 font-medium">
                {undoError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
