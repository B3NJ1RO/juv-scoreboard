import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ScoreMovementRow } from '@/types/database';
import { formatTimestamp, resolveOperatorName } from '@/utils';
import {
  Card,
  Button,
  Badge,
  ScoreBadge,
  Modal,
  EmptyState,
  LoadingScreen,
} from '@/components/common';
import { useAdminScoreboard, useAuth } from '@/hooks';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

const OPERATION_LABELS: Record<ScoreMovementRow['operation_type'], string> = {
  quick: 'Rápido',
  custom: 'Personalizado',
  bulk: 'Global',
  undo: 'Ajuste',
};

export const AdminHistoryPage: React.FC = () => {
  const { permissions, isConfigured } = useAuth();
  const {
    competition,
    groups,
    movements,
    profiles,
    status,
    isLoading,
    error,
    refresh,
    undoMovement,
    clearScoreMovements,
    isClearHistoryPending,
    pendingMovementIds,
    pendingSyncMovementIds,
  } = useAdminScoreboard();

  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [selectedEntry, setSelectedEntry] = useState<ScoreMovementRow | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [isClearHistoryConfirmOpen, setClearHistoryConfirmOpen] = useState(false);
  const [clearHistoryError, setClearHistoryError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const confirmClearHistory = async () => {
    setClearHistoryError(null);
    const result = await clearScoreMovements();
    if (result.success) {
      setClearHistoryConfirmOpen(false);
      showFeedback({
        type: 'success',
        message: 'Historial de movimientos borrado correctamente.',
      });
    } else {
      setClearHistoryError(
        result.error ?? 'No se pudo borrar el historial de movimientos.'
      );
    }
  };

  const showFeedback = useCallback((next: Feedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 4500);
  }, []);

  const groupMap = useMemo(
    () => new Map(groups.map((group) => [group.id, group])),
    [groups]
  );

  const currentEpoch = competition?.score_epoch ?? 0;

  const filteredHistory = movements.filter((entry) => {
    if (filterGroupId === 'all') return true;
    return entry.group_id === filterGroupId;
  });

  const isFromPreviousEpoch = (entry: ScoreMovementRow): boolean =>
    (entry.score_epoch ?? 0) !== currentEpoch;

  const openUndo = (entry: ScoreMovementRow) => {
    if (isFromPreviousEpoch(entry)) return;
    setSelectedEntry(entry);
    setUndoError(null);
  };

  const closeUndo = () => {
    if (selectedEntry && pendingMovementIds.has(selectedEntry.id)) return;
    setSelectedEntry(null);
    setUndoError(null);
  };

  const confirmUndo = async () => {
    if (!selectedEntry) return;
    setUndoError(null);
    const group = groupMap.get(selectedEntry.group_id);
    const result = await undoMovement(selectedEntry.id);
    if (result.success) {
      const points = selectedEntry.points;
      showFeedback({
        type: 'success',
        message: result.cancelledOffline
          ? 'Movimiento local pendiente cancelado antes de enviarse al servidor.'
          : result.queued
            ? `Reversión de ${points > 0 ? `+${points}` : points} pts guardada sin conexión en ${
                group?.name ?? 'el grupo'
              }. Pendiente de sincronizar.`
            : `Movimiento de ${points > 0 ? `+${points}` : points} pts revertido en ${
                group?.name ?? 'el grupo'
              }.`,
      });
      setSelectedEntry(null);
    } else {
      setUndoError(result.error ?? 'No se pudo revertir el movimiento.');
    }
  };

  const isUndoing = Boolean(
    selectedEntry && pendingMovementIds.has(selectedEntry.id)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-2 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Auditoría</Badge>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured ? (status === 'SUBSCRIBED' ? 'En vivo' : status) : 'Modo demo local'}
            </Badge>
            <Badge variant="default">Ronda {currentEpoch}</Badge>
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Historial de Movimientos
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            {competition
              ? `${competition.name} · grupo, puntos, operador, hora y nota opcional.`
              : 'Registro cronológico de movimientos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="groupFilter" className="text-xs text-muted">
            Filtrar por grupo:
          </label>
          <select
            id="groupFilter"
            value={filterGroupId}
            onChange={(event) => setFilterGroupId(event.target.value)}
            className="min-h-11 cursor-pointer rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink focus:outline-none focus:ring-1 focus:ring-arena"
          >
            <option value="all">Todos los grupos ({movements.length})</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            {isLoading ? 'Actualizando...' : 'Actualizar'}
          </Button>

          {permissions.canClearHistory && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setClearHistoryError(null);
                setClearHistoryConfirmOpen(true);
              }}
              disabled={isClearHistoryPending || movements.length === 0}
            >
              Borrar historial
            </Button>
          )}
        </div>
      </div>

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

      {!permissions.canUndoMovements && (
        <div className="rounded-xl border border-line bg-surface p-3 text-xs text-muted">
          Tu rol <strong className="text-ink">{permissions.canViewAudits ? 'permite' : 'no permite'}</strong>{' '}
          consultar la auditoría, pero solo Admin y Superadmin pueden deshacer movimientos.
        </div>
      )}

      <p className="text-[11px] text-muted">
        Los movimientos de rondas anteriores al último reinicio se conservan en la
        auditoría, pero no pueden deshacerse ni vuelven a contar en las franjas.
      </p>

      {isLoading ? (
        <LoadingScreen
          message="Cargando historial..."
          submessage="Sincronizando movimientos y operadores"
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
      ) : error ? (
        <div className="rounded-xl border border-arena/50 bg-arena/10 p-3 text-xs text-muted">
          {error}
        </div>
      ) : filteredHistory.length === 0 ? (
        <EmptyState
          title="Sin movimientos registrados"
          description={
            filterGroupId === 'all'
              ? 'Aún no hay movimientos de puntuación para esta competencia.'
              : 'No hay movimientos para el grupo seleccionado.'
          }
          actionLabel={filterGroupId === 'all' ? undefined : 'Ver todos los grupos'}
          onAction={filterGroupId === 'all' ? undefined : () => setFilterGroupId('all')}
        />
      ) : (
        <Card className="overflow-hidden border-line p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs sm:text-sm">
              <thead className="border-b border-line bg-surface-2/90 text-[11px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Hora</th>
                  <th className="px-4 py-3 font-semibold">Grupo</th>
                  <th className="px-4 py-3 text-center font-semibold">Puntos</th>
                  <th className="px-4 py-3 font-semibold">Tipo</th>
                  <th className="px-4 py-3 font-semibold">Nota</th>
                  <th className="px-4 py-3 font-semibold">Operador</th>
                  <th className="px-4 py-3 text-right font-semibold">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/80">
                {filteredHistory.map((entry) => {
                  const group = groupMap.get(entry.group_id);
                  const isPending = pendingMovementIds.has(entry.id);
                  const isPendingSync = pendingSyncMovementIds.has(entry.id);
                  const previousEpoch = isFromPreviousEpoch(entry);

                  return (
                    <tr
                      key={entry.id}
                      className={`transition-colors hover:bg-surface-2/40 ${
                        entry.undone ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-muted">
                        {formatTimestamp(entry.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-bold text-ink">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full shadow-sm"
                            style={{ backgroundColor: group ? group.color : '#739099' }}
                          />
                          <span className={entry.undone ? 'line-through' : ''}>
                            {group ? group.name : 'Grupo no encontrado'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <ScoreBadge delta={entry.points} size="sm" />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={entry.operation_type === 'bulk' ? 'info' : 'default'}>
                            {OPERATION_LABELS[entry.operation_type]}
                          </Badge>
                          {previousEpoch && (
                            <Badge variant="default">Ronda anterior</Badge>
                          )}
                          {isPendingSync && (
                            <Badge variant="warning">Pendiente de sincronizar</Badge>
                          )}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-ink/80">
                        <span className="line-clamp-2">{entry.reason ?? '—'}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-muted">
                        <div>{resolveOperatorName(entry.created_by, profiles)}</div>
                        {entry.undone && entry.undone_at && (
                          <div className="mt-0.5 text-[11px] text-terracota">
                            Revertido por {resolveOperatorName(entry.undone_by, profiles)} ·{' '}
                            {formatTimestamp(entry.undone_at)}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        {entry.undone ? (
                          <span className="text-[11px] font-semibold uppercase text-muted">
                            Revertido
                          </span>
                        ) : previousEpoch ? (
                          <span className="text-[11px] font-semibold text-muted">
                            No reversible
                          </span>
                        ) : permissions.canUndoMovements ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => openUndo(entry)}
                            className="text-xs text-muted hover:bg-terracota/15 hover:text-terracota"
                          >
                            {isPending ? 'Revirtiendo...' : 'Deshacer'}
                          </Button>
                        ) : (
                          <span className="text-[11px] font-semibold text-muted">
                            Solo Admin
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {groups.length === 0 && competition && !isLoading && (
        <Card className="text-xs text-muted">
          No hay grupos configurados.{' '}
          <Link to="/admin/settings" className="font-semibold text-azulgris hover:text-arena">
            Ir a configuración de grupos
          </Link>
        </Card>
      )}

      <Modal
        isOpen={Boolean(selectedEntry)}
        onClose={closeUndo}
        title="Confirmar reversión"
        description="El movimiento original no se borra; queda marcado como revertido en la auditoría."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeUndo}
              disabled={isUndoing}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void confirmUndo()}
              disabled={isUndoing}
            >
              {isUndoing ? 'Revirtiendo...' : 'Confirmar y revertir'}
            </Button>
          </>
        }
      >
        {selectedEntry && (
          <div className="space-y-3">
            <div className="space-y-1.5 rounded-xl border border-line bg-surface-2/60 p-3 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-muted">Grupo:</span>
                <span className="font-bold text-ink">
                  {groupMap.get(selectedEntry.group_id)?.name ?? 'Grupo no encontrado'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Puntos:</span>
                <ScoreBadge delta={selectedEntry.points} size="sm" />
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Operador original:</span>
                <span className="text-ink">
                  {resolveOperatorName(selectedEntry.created_by, profiles)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted">Nota:</span>
                <span className="text-right text-ink">
                  {selectedEntry.reason || 'Sin nota'}
                </span>
              </div>
            </div>

            {undoError && (
              <p role="alert" className="text-xs font-medium text-terracota">
                {undoError}
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={isClearHistoryConfirmOpen}
        onClose={() => {
          if (!isClearHistoryPending) {
            setClearHistoryConfirmOpen(false);
            setClearHistoryError(null);
          }
        }}
        title="Borrar historial completo"
        description="Esta acción eliminará de forma irreversible todos los registros de movimientos de puntuación de la competencia."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setClearHistoryConfirmOpen(false);
                setClearHistoryError(null);
              }}
              disabled={isClearHistoryPending}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void confirmClearHistory()}
              disabled={isClearHistoryPending}
            >
              {isClearHistoryPending ? 'Borrando...' : 'Sí, borrar historial'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-muted">
          <p>
            Se eliminarán <strong className="text-ink">{movements.length}</strong> movimientos
            registrados hasta el momento.
          </p>
          <div className="rounded-xl border border-terracota/40 bg-terracota/10 p-3 text-ink">
            <strong>Atención:</strong> Las puntuaciones de los grupos volverán efectivamente a cero
            en la proyección y en el panel porque no quedarán movimientos que sumar.
          </div>
          {clearHistoryError && (
            <p role="alert" className="text-xs font-semibold text-terracota">
              {clearHistoryError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
