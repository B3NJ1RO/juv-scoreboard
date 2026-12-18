import React, { useState } from 'react';
import type { Group, ScoreEntry } from '@/types';
import { MOCK_GROUPS, MOCK_HISTORY } from '@/utils';
import {
  StatCard,
  LoadingScreen,
  EmptyState,
  Modal,
  Button,
} from '@/components/common';
import {
  GroupCardAdmin,
  HistoryFeedAdmin,
  BulkActionPanel,
} from '@/components/admin';

export const AdminDashboardPage: React.FC = () => {
  // Mock states for visual previewing and verifying requirement 7 (loading & empty states)
  const [groups, setGroups] = useState<Group[]>(MOCK_GROUPS);
  const [history, setHistory] = useState<ScoreEntry[]>(MOCK_HISTORY);
  const [isLoadingView, setIsLoadingView] = useState<boolean>(false);
  const [isEmptyView, setIsEmptyView] = useState<boolean>(false);

  // Undo confirmation modal state
  const [undoModalOpen, setUndoModalOpen] = useState<boolean>(false);
  const [selectedEntryToUndo, setSelectedEntryToUndo] = useState<{
    entry: ScoreEntry;
    groupName: string;
  } | null>(null);

  // Quick points notification feedback
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Sort groups by score descending to calculate rank
  const sortedGroups = [...groups].sort((a, b) => b.score - a.score);
  const leaderGroup = sortedGroups[0];
  const totalPoints = groups.reduce((acc, g) => acc + g.score, 0);

  // Handler for quick score simulation (mock)
  const handleQuickAction = (groupId: string, delta: number) => {
    const targetGroup = groups.find((g) => g.id === groupId);
    if (!targetGroup) return;

    setFeedbackMessage(
      `Acción visual: ${delta > 0 ? `+${delta}` : delta} pts aplicados a "${targetGroup.name}" (Modo Visualización)`
    );
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  // Handler for bulk action simulation (mock)
  const handleBulkPoints = (delta: number) => {
    setFeedbackMessage(
      `Acción visual: ${delta > 0 ? `+${delta}` : delta} pts aplicados a TODOS los grupos (Modo Visualización)`
    );
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  // Handler to open undo modal
  const handleOpenUndo = (entry: ScoreEntry, groupName: string) => {
    setSelectedEntryToUndo({ entry, groupName });
    setUndoModalOpen(true);
  };

  // Confirm undo simulation
  const handleConfirmUndo = () => {
    if (selectedEntryToUndo) {
      const points = selectedEntryToUndo.entry.points ?? selectedEntryToUndo.entry.delta ?? 0;
      setFeedbackMessage(
        `Movimiento revertido: Se deshizo la asignación de ${points} pts a "${selectedEntryToUndo.groupName}"`
      );
      setTimeout(() => setFeedbackMessage(null), 3500);
    }
    setUndoModalOpen(false);
    setSelectedEntryToUndo(null);
  };

  // Toggle for testing Empty State
  const toggleEmptyView = () => {
    setIsEmptyView(!isEmptyView);
    if (!isEmptyView) {
      setGroups([]);
      setHistory([]);
    } else {
      setGroups(MOCK_GROUPS);
      setHistory(MOCK_HISTORY);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header & View Simulator Toggles */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-950 text-indigo-300 border border-indigo-800">
              Panel Administrativo
            </span>
            <span className="text-xs text-slate-500">&bull;</span>
            <span className="text-xs text-slate-400">Datos Ficticios de Prueba</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Control de Puntuación
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Administración rápida de puntos para grupos juveniles con registro de auditoría.
          </p>
        </div>

        {/* Development & Demo Toggles for requirement 7 */}
        <div className="flex items-center gap-2 self-start sm:self-auto bg-slate-900 border border-slate-800 rounded-xl p-1.5 shadow-inner">
          <button
            onClick={() => setIsLoadingView(!isLoadingView)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              isLoadingView
                ? 'bg-amber-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Probar pantalla de carga (Requisito 7)"
          >
            {isLoadingView ? 'Detener Carga' : 'Simular Carga'}
          </button>
          <button
            onClick={toggleEmptyView}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              isEmptyView
                ? 'bg-rose-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Probar estado vacío (Requisito 7)"
          >
            {isEmptyView ? 'Restaurar Datos' : 'Simular Vacío'}
          </button>
        </div>
      </div>

      {/* Visual Feedback Toast Notification */}
      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-indigo-950/90 border border-indigo-700 text-indigo-200 text-xs sm:text-sm font-semibold flex items-center justify-between shadow-lg animate-fadeIn">
          <div className="flex items-center gap-2">
            <span>✨</span>
            <span>{feedbackMessage}</span>
          </div>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-indigo-400 hover:text-white text-xs ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* Conditional Rendering: Loading State */}
      {isLoadingView ? (
        <LoadingScreen
          message="Cargando panel de control..."
          submessage="Simulando obtención de puntuaciones y grupos activos"
        />
      ) : isEmptyView || groups.length === 0 ? (
        /* Conditional Rendering: Empty State */
        <EmptyState
          title="No hay grupos registrados"
          description="Aún no se han configurado los grupos para este evento. Dirígete a la sección de configuración para dar de alta entre 6 y 10 grupos."
          actionLabel="Ir a Configuración de Grupos"
          onAction={toggleEmptyView}
        />
      ) : (
        /* Normal Content View */
        <>
          {/* Summary Stat Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Grupos Activos"
              value={groups.length}
              subtext="Entre 6 y 10 permitidos"
              icon="👥"
              accentColor="#6366f1"
            />
            <StatCard
              title="Puntos Totales"
              value={totalPoints}
              subtext="Distribuidos en el evento"
              icon="🎯"
              accentColor="#3b82f6"
            />
            <StatCard
              title="Grupo Líder"
              value={leaderGroup ? leaderGroup.name : 'N/A'}
              subtext={leaderGroup ? `${leaderGroup.score} puntos acumulados` : undefined}
              icon="👑"
              accentColor={leaderGroup ? leaderGroup.color : '#eab308'}
            />
            <StatCard
              title="Movimientos"
              value={history.length}
              subtext="Auditoría registrada"
              icon="⚡"
              accentColor="#ec4899"
            />
          </div>

          {/* Main Grid: Groups & Controls on Left, History & Bulk on Right */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left 2 Cols: Active Groups Grid */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <span>🏆</span> Grupos en Competencia
                  </h3>
                  <p className="text-xs text-slate-400">
                    Botones de un clic para sumar o restar 10, 50 y 100 puntos.
                  </p>
                </div>
                <span className="text-xs text-slate-500 font-mono">
                  {groups.length} grupos configurados
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {sortedGroups.map((group, index) => (
                  <GroupCardAdmin
                    key={group.id}
                    group={group}
                    rank={index + 1}
                    onQuickAction={handleQuickAction}
                    onCustomAction={(g) =>
                      setFeedbackMessage(
                        `Modal de puntos personalizados abierto para "${g.name}" (Visual)`
                      )
                    }
                  />
                ))}
              </div>
            </div>

            {/* Right 1 Col: Bulk Actions & Recent History */}
            <div className="space-y-6">
              {/* Bulk Action Panel */}
              <BulkActionPanel onBulkPoints={handleBulkPoints} />

              {/* Recent Activity Card */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>📜</span> Movimientos Recientes
                    </h4>
                    <p className="text-xs text-slate-400">
                      Historial con confirmación para revertir
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                    Últimos {history.length}
                  </span>
                </div>

                <HistoryFeedAdmin
                  entries={history}
                  groups={groups}
                  onUndoClick={handleOpenUndo}
                  maxItems={6}
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Undo Confirmation Modal (Requirement: Deshacer con confirmación) */}
      <Modal
        isOpen={undoModalOpen}
        onClose={() => setUndoModalOpen(false)}
        title="Confirmar reversión de puntos"
        description="Esta acción revertirá los puntos aplicados en el movimiento seleccionado."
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
              Sí, deshacer movimiento
            </Button>
          </>
        }
      >
        {selectedEntryToUndo && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Grupo afectado:</span>
                <span className="font-bold text-white">{selectedEntryToUndo.groupName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Puntaje aplicado:</span>
                <span className="font-mono font-bold text-indigo-400">
                  {(selectedEntryToUndo.entry.points ?? selectedEntryToUndo.entry.delta ?? 0) > 0
                    ? `+${selectedEntryToUndo.entry.points ?? selectedEntryToUndo.entry.delta ?? 0}`
                    : (selectedEntryToUndo.entry.points ?? selectedEntryToUndo.entry.delta ?? 0)}{' '}
                  pts
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Motivo:</span>
                <span className="text-slate-300">{selectedEntryToUndo.entry.reason || 'Sin motivo'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Registrado por:</span>
                <span className="text-slate-300">{selectedEntryToUndo.entry.responsibleUser ?? selectedEntryToUndo.entry.appliedBy}</span>
              </div>
            </div>

            <p className="text-xs text-rose-300/90 font-medium">
              ⚠️ Al confirmar, el marcador del grupo se actualizará automáticamente y el movimiento quedará marcado como revertido en el historial de auditoría.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
};
