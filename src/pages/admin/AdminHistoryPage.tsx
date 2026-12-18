import React, { useCallback, useEffect, useRef, useState } from 'react';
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
    pendingMovementIds,
  } = useAdminScoreboard();

  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [selectedEntry, setSelectedEntry] = useState<ScoreMovementRow | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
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

  const groupMap = new Map(groups.map((group) => [group.id, group]));

  const filteredHistory = movements.filter((entry) => {
    if (filterGroupId === 'all') return true;
    return entry.group_id === filterGroupId;
  });

  const openUndo = (entry: ScoreMovementRow) => {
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
        message: `Movimiento de ${points > 0 ? `+${points}` : points} pts revertido en ${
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-purple-950 text-purple-300 border border-purple-800">
              Auditoría
            </span>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured ? (status === 'SUBSCRIBED' ? 'En vivo' : status) : 'Modo demo local'}
            </Badge>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Historial de Movimientos
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            {competition
              ? `${competition.name} · grupo, puntos, operador, hora y nota opcional.`
              : 'Registro cronológico de movimientos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="groupFilter" className="text-xs text-slate-400">
            Filtrar por grupo:
          </label>
          <select
            id="groupFilter"
            value={filterGroupId}
            onChange={(event) => setFilterGroupId(event.target.value)}
            className="bg-slate-900 text-slate-200 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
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
        </div>
      </div>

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

      {!permissions.canUndoMovements && (
        <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
          Tu rol <strong className="text-slate-200">{permissions.canViewAudits ? 'permite' : 'no permite'}</strong>{' '}
          consultar la auditoría, pero solo Admin y Superadmin pueden deshacer movimientos.
        </div>
      )}

      {isLoading ? (
        <LoadingScreen
          message="Cargando historial..."
          submessage="Sincronizando movimientos y operadores"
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
      ) : error ? (
        <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-xs">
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
        <Card className="overflow-hidden p-0 border-slate-800">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Hora</th>
                  <th className="py-3 px-4 font-semibold">Grupo</th>
                  <th className="py-3 px-4 font-semibold text-center">Puntos</th>
                  <th className="py-3 px-4 font-semibold">Tipo</th>
                  <th className="py-3 px-4 font-semibold">Nota</th>
                  <th className="py-3 px-4 font-semibold">Operador</th>
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredHistory.map((entry) => {
                  const group = groupMap.get(entry.group_id);
                  const isPending = pendingMovementIds.has(entry.id);

                  return (
                    <tr
                      key={entry.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        entry.undone ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {formatTimestamp(entry.created_at)}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 shadow-sm"
                            style={{ backgroundColor: group ? group.color : '#6366f1' }}
                          />
                          <span className={entry.undone ? 'line-through' : ''}>
                            {group ? group.name : 'Grupo no encontrado'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <ScoreBadge delta={entry.points} size="sm" />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <Badge variant={entry.operation_type === 'bulk' ? 'info' : 'default'}>
                          {OPERATION_LABELS[entry.operation_type]}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-slate-300 max-w-xs">
                        <span className="line-clamp-2">{entry.reason ?? '—'}</span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        <div>{resolveOperatorName(entry.created_by, profiles)}</div>
                        {entry.undone && entry.undone_at && (
                          <div className="text-[11px] text-rose-300/80 mt-0.5">
                            Revertido por {resolveOperatorName(entry.undone_by, profiles)} ·{' '}
                            {formatTimestamp(entry.undone_at)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {entry.undone ? (
                          <span className="text-[11px] text-slate-500 font-semibold uppercase">
                            Revertido
                          </span>
                        ) : permissions.canUndoMovements ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => openUndo(entry)}
                            className="text-xs text-slate-400 hover:text-rose-400 hover:bg-rose-950/40"
                          >
                            {isPending ? 'Revirtiendo...' : 'Deshacer'}
                          </Button>
                        ) : (
                          <span className="text-[11px] text-slate-500 font-semibold">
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
        <Card className="text-xs text-slate-400">
          No hay grupos configurados.{' '}
          <Link to="/admin/settings" className="text-indigo-400 hover:text-indigo-300 font-semibold">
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
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Grupo:</span>
                <span className="font-bold text-white">
                  {groupMap.get(selectedEntry.group_id)?.name ?? 'Grupo no encontrado'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Puntos:</span>
                <ScoreBadge delta={selectedEntry.points} size="sm" />
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Operador original:</span>
                <span className="text-slate-300">
                  {resolveOperatorName(selectedEntry.created_by, profiles)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Nota:</span>
                <span className="text-slate-300 text-right">
                  {selectedEntry.reason || 'Sin nota'}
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
