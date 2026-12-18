import React, { useState } from 'react';
import type { ScoreEntry } from '@/types';
import { MOCK_GROUPS, MOCK_HISTORY, formatTimestamp } from '@/utils';
import { Card, Button, ScoreBadge, Modal, EmptyState } from '@/components/common';

export const AdminHistoryPage: React.FC = () => {
  const [history] = useState<ScoreEntry[]>(MOCK_HISTORY);
  const [filterGroupId, setFilterGroupId] = useState<string>('all');
  const [undoModalOpen, setUndoModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<ScoreEntry | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const groupMap = new Map(MOCK_GROUPS.map((g) => [g.id, g]));

  const filteredHistory = history.filter((entry) => {
    if (filterGroupId === 'all') return true;
    return entry.groupId === filterGroupId;
  });

  const handleOpenUndo = (entry: ScoreEntry) => {
    setSelectedEntry(entry);
    setUndoModalOpen(true);
  };

  const handleConfirmUndo = () => {
    if (selectedEntry) {
      const group = groupMap.get(selectedEntry.groupId);
      const points = selectedEntry.points ?? selectedEntry.delta ?? 0;
      setFeedback(
        `Se ha revertido el movimiento de ${points} pts para "${group ? group.name : 'Grupo'}"`
      );
      setTimeout(() => setFeedback(null), 3000);
    }
    setUndoModalOpen(false);
    setSelectedEntry(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-purple-950 text-purple-300 border border-purple-800">
            Auditoría
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Historial de Movimientos
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Registro cronológico detallado de todos los puntos sumados, restados y revertidos.
          </p>
        </div>

        {/* Filter by Group */}
        <div className="flex items-center gap-2">
          <label htmlFor="groupFilter" className="text-xs text-slate-400">
            Filtrar:
          </label>
          <select
            id="groupFilter"
            value={filterGroupId}
            onChange={(e) => setFilterGroupId(e.target.value)}
            className="bg-slate-900 text-slate-200 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Todos los grupos ({history.length})</option>
            {MOCK_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div className="p-3 rounded-xl bg-indigo-950 border border-indigo-700 text-indigo-200 text-xs font-semibold">
          ✨ {feedback}
        </div>
      )}

      {/* History Table Card */}
      {filteredHistory.length === 0 ? (
        <EmptyState
          title="Sin movimientos coincidentes"
          description="No se encontraron registros de puntuación para el filtro seleccionado."
          actionLabel="Ver todos los grupos"
          onAction={() => setFilterGroupId('all')}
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
                  <th className="py-3 px-4 font-semibold">Motivo / Actividad</th>
                  <th className="py-3 px-4 font-semibold">Registrado Por</th>
                  <th className="py-3 px-4 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredHistory.map((entry) => {
                  const group = groupMap.get(entry.groupId);
                  return (
                    <tr
                      key={entry.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        entry.undone ? 'opacity-40 line-through bg-slate-900/30' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 shadow-sm"
                            style={{ backgroundColor: group ? group.color : '#6366f1' }}
                          />
                          <span>{group ? group.name : 'Grupo no encontrado'}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <ScoreBadge delta={entry.points ?? entry.delta ?? 0} size="sm" />
                      </td>
                      <td className="py-3.5 px-4 text-slate-300 max-w-xs truncate">
                        {entry.reason || 'Sin motivo registrado'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        {entry.responsibleUser ?? entry.appliedBy}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {!entry.undone ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenUndo(entry)}
                            className="text-xs text-slate-400 hover:text-rose-400 hover:bg-rose-950/40"
                          >
                            Deshacer
                          </Button>
                        ) : (
                          <span className="text-[11px] text-slate-500 font-semibold uppercase">
                            Revertido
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

      {/* Undo Modal */}
      <Modal
        isOpen={undoModalOpen}
        onClose={() => setUndoModalOpen(false)}
        title="Confirmación de Auditoría"
        description="Reversión segura de puntuación con registro de cambios"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUndoModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmUndo}
            >
              Confirmar y Revertir
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-300 leading-relaxed">
          ¿Estás seguro de que deseas revertir este movimiento? La puntuación del grupo se ajustará en el marcador y la acción quedará asentada como revertida.
        </p>
      </Modal>
    </div>
  );
};
