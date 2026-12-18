import React, { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import type { Group } from '@/types';
import { MOCK_GROUPS } from '@/utils';
import { ObsHeader, LeaderboardRow, DisplayTicker } from '@/components/display';
import { LoadingScreen, EmptyState } from '@/components/common';

export const ScoreboardDisplayPage: React.FC = () => {
  const [groups, setGroups] = useState<Group[]>(MOCK_GROUPS);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Calculate ranks handling ties (standard competition ranking: 1, 2, 2, 4...)
  const sorted = [...groups].sort((a, b) => b.score - a.score);
  const maxScore = sorted[0]?.score ?? 1;

  // Compute ranks and identify ties
  const rankedGroups = sorted.map((group, index, array) => {
    let rank = 1;
    for (let i = 0; i < index; i++) {
      if ((array[i]?.score ?? 0) > group.score) {
        rank = i + 2;
      }
    }

    // Check if another group has identical score
    const isTied = array.some((other) => other.id !== group.id && other.score === group.score);

    return {
      group,
      rank,
      isTied,
    };
  });

  return (
    <div className="w-full flex flex-col justify-between min-h-[calc(100vh-4rem)]">
      {/* OBS Top Event Header */}
      <div>
        <ObsHeader
          title="Cena de Gala Juvenil"
          subtitle="Tablero General de Posiciones &bull; En Vivo"
        />

        {/* Development helpers: Subtle toggle for testing loading & empty states */}
        <div className="flex justify-end gap-2 mb-4 opacity-40 hover:opacity-100 transition-opacity">
          <button
            onClick={() => setIsLoading(!isLoading)}
            className="text-[10px] bg-slate-900 border border-slate-800 text-slate-400 hover:text-white px-2 py-0.5 rounded cursor-pointer"
          >
            {isLoading ? 'Modo Normal' : 'Simular Carga'}
          </button>
          <button
            onClick={() => setGroups(groups.length > 0 ? [] : MOCK_GROUPS)}
            className="text-[10px] bg-slate-900 border border-slate-800 text-slate-400 hover:text-white px-2 py-0.5 rounded cursor-pointer"
          >
            {groups.length > 0 ? 'Simular Vacío' : 'Restaurar Datos'}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col justify-center">
        {isLoading ? (
          <LoadingScreen
            message="Actualizando Marcador de Proyección..."
            submessage="Calculando posiciones y empates para transmisión en vivo"
          />
        ) : groups.length === 0 ? (
          <EmptyState
            title="Tablero de Proyección en Espera"
            description="El evento aún no ha iniciado o no se han cargado grupos para proyectar. La transmisión se actualizará en cuanto se activen los grupos."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 my-auto">
            <AnimatePresence mode="popLayout">
              {rankedGroups.map(({ group, rank, isTied }) => (
                <LeaderboardRow
                  key={group.id}
                  group={group}
                  rank={rank}
                  isTied={isTied}
                  maxScore={maxScore}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* OBS Bottom Activity Ticker */}
      <DisplayTicker
        message="⚡ ¡Fénix Radiante lidera con 850 pts! Titanes Azules y Leones Dorados empatan en 2° puesto con 720 pts."
      />
    </div>
  );
};
