import React, { useEffect, useMemo, useState } from 'react';
import type { CompetitionStatus } from '@/types/database';
import {
  getDisplayConnectionMeta,
  getDisplayGroupBars,
  resolveActiveScene,
  resolveTimerSnapshot,
  type DisplayTimerSnapshot,
} from '@/domain/display';
import { useDisplayScoreboard, useTuttiFruttiDisplay } from '@/hooks';
import {
  CeremonyScene,
  DisplayGroupBarsList,
  DisplayTimerOverlay,
  ObsHeader,
  TuttiFruttiScene,
} from '@/components/display';
import { LoadingScreen } from '@/components/common';

function getCompetitionSubtitle(status: CompetitionStatus | undefined): string {
  switch (status) {
    case 'active':
      return 'Puntuación en vivo';
    case 'paused':
      return 'Competencia en pausa';
    case 'draft':
      return 'Preparación de la competencia';
    case 'finished':
      return 'Competencia finalizada';
    default:
      return 'Proyección en vivo';
  }
}

const STOPPED_TIMER: DisplayTimerSnapshot = {
  status: 'stopped',
  remainingSeconds: 0,
  showMinutes: false,
  durationSeconds: 0,
  sequence: 0,
  lastAction: null,
};

export const ScoreboardDisplayPage: React.FC = () => {
  const {
    competition,
    groups,
    movements,
    publication,
    results,
    displayState,
    clockOffsetMs,
    connectionState,
    isLoading,
    error,
  } = useDisplayScoreboard();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, []);

  const scoreEpoch = competition?.score_epoch ?? 0;

  const barItems = useMemo(
    () => getDisplayGroupBars(groups, movements, scoreEpoch),
    [groups, movements, scoreEpoch]
  );

  const timerSnapshot = useMemo<DisplayTimerSnapshot>(() => {
    if (!displayState) return STOPPED_TIMER;
    return resolveTimerSnapshot(displayState, clockOffsetMs, nowMs);
  }, [clockOffsetMs, displayState, nowMs]);

  const activeScene = resolveActiveScene(displayState, Boolean(publication));
  const connectionMeta = getDisplayConnectionMeta(connectionState);

  const { displayState: tuttiFruttiState, clockOffsetMs: tuttiClockOffsetMs, isLoading: tuttiFruttiLoading, error: tuttiFruttiError } =
    useTuttiFruttiDisplay(activeScene === 'tutti_frutti');

  return (
    <div className="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden">
      <ObsHeader
        title={competition?.name ?? 'Cena de Gala Juvenil'}
        subtitle={getCompetitionSubtitle(competition?.status)}
        connectionLabel="EN VIVO"
        connectionTone={connectionMeta.tone}
      />

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col py-[clamp(0.5rem,1vh,0.9rem)]">
        {activeScene === 'ceremony' ? (
          <CeremonyScene
            key={publication?.id ?? 'ceremony-waiting'}
            publication={publication}
            results={results}
            isLoading={isLoading}
            error={error}
          />
        ) : activeScene === 'tutti_frutti' ? (
          <TuttiFruttiScene
            state={tuttiFruttiState}
            clockOffsetMs={tuttiClockOffsetMs}
            isLoading={tuttiFruttiLoading}
            error={tuttiFruttiError}
          />
        ) : isLoading && barItems.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <LoadingScreen
              message="Conectando proyección…"
              submessage="Sincronizando grupos, movimientos y contador"
            />
          </div>
        ) : error && !competition ? (
          <div className="flex min-h-0 flex-1 items-center justify-center px-4">
            <div className="max-w-xl space-y-2 rounded-3xl border border-terracota/50 bg-terracota/10 px-6 py-6 text-center">
              <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-ink">
                Sin conexión con la competencia
              </p>
              <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-muted">
                {error}
              </p>
              <p className="text-[clamp(0.55rem,0.72vw,0.72rem)] text-muted/80">
                La proyección reintentará conectarse automáticamente.
              </p>
            </div>
          </div>
        ) : barItems.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center px-4">
            <div className="max-w-xl space-y-2 rounded-3xl border border-line bg-surface/70 px-6 py-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-azulgris/40 bg-azulgris/15 text-2xl">
                🎯
              </div>
              <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-ink">
                Proyección en espera
              </p>
              <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-muted">
                {competition
                  ? 'No hay grupos activos para mostrar en este momento.'
                  : 'No hay una competencia activa para proyectar.'}
              </p>
            </div>
          </div>
        ) : (
          <DisplayGroupBarsList items={barItems} />
        )}
      </div>

      <DisplayTimerOverlay snapshot={timerSnapshot} />
    </div>
  );
};
