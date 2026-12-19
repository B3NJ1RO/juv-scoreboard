import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { CompetitionStatus } from '@/types/database';
import {
  DISPLAY_FEED_LIMIT,
  DISPLAY_MOVEMENT_LIMIT,
  describeDisplayMovement,
  getDisplayConnectionMeta,
  getDisplayGridLayout,
  getDisplayMovements,
  getLatestDisplayMovementByGroup,
  getVisibleDisplayGroups,
} from '@/domain/display';
import { useDisplayScoreboard } from '@/hooks';
import {
  DisplayGroupCard,
  DisplayMovementFeed,
  DisplayTicker,
  ObsHeader,
} from '@/components/display';
import { LoadingScreen } from '@/components/common';
import { formatTimestamp } from '@/utils';

function getCompetitionSubtitle(status: CompetitionStatus | undefined): string {
  switch (status) {
    case 'active':
      return 'Puntuación en vivo · Etapa de competencia';
    case 'paused':
      return 'Competencia en pausa';
    case 'draft':
      return 'Preparación de la competencia';
    case 'finished':
      return 'Competencia finalizada · Ceremonia próximamente';
    default:
      return 'Proyección en vivo';
  }
}

export const ScoreboardDisplayPage: React.FC = () => {
  const {
    competition,
    groups,
    movements,
    connectionState,
    isLoading,
    error,
    lastUpdatedAt,
  } = useDisplayScoreboard();

  const visibleGroups = useMemo(
    () => getVisibleDisplayGroups(groups),
    [groups]
  );

  const displayMovements = useMemo(
    () => getDisplayMovements(movements, groups, DISPLAY_MOVEMENT_LIMIT),
    [movements, groups]
  );

  const latestMovementByGroup = useMemo(
    () => getLatestDisplayMovementByGroup(displayMovements),
    [displayMovements]
  );

  const feedItems = useMemo(
    () => displayMovements.slice(0, DISPLAY_FEED_LIMIT),
    [displayMovements]
  );

  const layout = useMemo(
    () => getDisplayGridLayout(visibleGroups.length),
    [visibleGroups.length]
  );

  const connectionMeta = getDisplayConnectionMeta(connectionState);
  const latestMovement = displayMovements[0];
  const latestMessage = latestMovement
    ? describeDisplayMovement(latestMovement)
    : 'Esperando el primer movimiento de puntuación…';
  const tickerMeta = `${connectionMeta.label} · ${
    lastUpdatedAt
      ? `Actualizado ${formatTimestamp(lastUpdatedAt)}`
      : 'Actualización automática'
  }`;

  return (
    <div className="w-full h-full min-h-0 flex flex-col overflow-hidden">
      <ObsHeader
        title={competition?.name ?? 'Cena de Gala Juvenil'}
        subtitle={getCompetitionSubtitle(competition?.status)}
        connectionLabel={connectionMeta.label}
        connectionTone={connectionMeta.tone}
      />

      <div className="flex-1 min-h-0 min-w-0 py-[clamp(0.55rem,1.1vh,1rem)] overflow-hidden">
        {isLoading && visibleGroups.length === 0 ? (
          <div className="h-full min-h-0 flex items-center justify-center">
            <LoadingScreen
              message="Conectando proyección…"
              submessage="Sincronizando grupos y movimientos en tiempo real"
            />
          </div>
        ) : error && !competition ? (
          <div className="h-full min-h-0 flex items-center justify-center">
            <div className="max-w-xl rounded-3xl border border-rose-800/70 bg-rose-950/30 px-8 py-7 text-center space-y-2">
              <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-rose-200">
                Sin conexión con la competencia
              </p>
              <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-rose-200/80">
                {error}
              </p>
              <p className="text-[clamp(0.55rem,0.72vw,0.72rem)] text-slate-400">
                La proyección reintentará conectarse automáticamente.
              </p>
            </div>
          </div>
        ) : visibleGroups.length === 0 ? (
          <div className="h-full min-h-0 flex items-center justify-center">
            <div className="max-w-xl rounded-3xl border border-slate-800 bg-slate-900/50 px-8 py-7 text-center space-y-2">
              <div className="mx-auto w-14 h-14 rounded-2xl border border-indigo-800/60 bg-indigo-950/50 flex items-center justify-center text-2xl">
                🎯
              </div>
              <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-white">
                Proyección en espera
              </p>
              <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-slate-400">
                {competition
                  ? 'No hay grupos activos para mostrar en este momento.'
                  : 'No hay una competencia activa para proyectar.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="h-full min-h-0 min-w-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_clamp(13.5rem,22vw,24rem)] gap-[clamp(0.65rem,1.3vw,1.35rem)]">
            <motion.section
              layout
              className="min-h-0 min-w-0 grid gap-[clamp(0.6rem,1.1vw,1.2rem)]"
              style={{
                gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
              }}
            >
              <AnimatePresence mode="popLayout">
                {visibleGroups.map((group) => (
                  <DisplayGroupCard
                    key={group.id}
                    group={group}
                    latestMovement={latestMovementByGroup.get(group.id)}
                  />
                ))}
              </AnimatePresence>
            </motion.section>

            <DisplayMovementFeed items={feedItems} />
          </div>
        )}
      </div>

      <DisplayTicker message={latestMessage} meta={tickerMeta} />
    </div>
  );
};
