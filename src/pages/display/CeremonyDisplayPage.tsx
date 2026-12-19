import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { CompetitionResultPublicationRow } from '@/types/database';
import {
  buildCeremonyPodium,
  buildCeremonyStandingsFromResults,
  getCeremonyRankLabel,
  getCeremonyRevealSteps,
  type CeremonyPodiumRank,
  type CeremonyRevealStep,
  type CeremonyStanding,
} from '@/domain/ceremony';
import {
  getDisplayConnectionMeta,
  getGroupInitials,
} from '@/domain/display';
import { useCeremonyScoreboard } from '@/hooks';
import { DisplayTicker, ObsHeader } from '@/components/display';
import { LoadingScreen } from '@/components/common';
import { formatDateTime } from '@/utils';

const REVEAL_START_DELAY_MS = 1400;
const REVEAL_STEP_INTERVAL_MS = 3800;
const PODIUM_COLUMN_ORDER: CeremonyPodiumRank[] = [2, 1, 3];

interface RankTheme {
  label: string;
  border: string;
  glow: string;
  baseGradient: string;
  baseBorder: string;
  score: string;
  badge: string;
  baseHeight: string;
  emoji: string;
}

const RANK_THEMES: Record<CeremonyPodiumRank, RankTheme> = {
  1: {
    label: '¡Gran Campeón!',
    border: 'border-amber-300/80',
    glow: 'shadow-[0_0_60px_rgba(251,191,36,0.32)]',
    baseGradient: 'from-amber-400 via-yellow-500 to-orange-600',
    baseBorder: 'border-amber-300/70',
    score: 'text-amber-200',
    badge: 'bg-amber-400/20 text-amber-100 border-amber-300/60',
    baseHeight: 'h-[clamp(5.5rem,14vh,10.5rem)]',
    emoji: '👑',
  },
  2: {
    label: 'Subcampeón',
    border: 'border-cyan-200/70',
    glow: 'shadow-[0_0_45px_rgba(103,232,249,0.24)]',
    baseGradient: 'from-sky-300 via-cyan-400 to-blue-600',
    baseBorder: 'border-cyan-200/60',
    score: 'text-cyan-100',
    badge: 'bg-cyan-400/20 text-cyan-100 border-cyan-300/50',
    baseHeight: 'h-[clamp(4rem,10vh,7.5rem)]',
    emoji: '🥈',
  },
  3: {
    label: 'Tercer puesto',
    border: 'border-orange-300/70',
    glow: 'shadow-[0_0_40px_rgba(251,146,60,0.22)]',
    baseGradient: 'from-orange-400 via-rose-500 to-fuchsia-600',
    baseBorder: 'border-orange-300/60',
    score: 'text-orange-100',
    badge: 'bg-orange-400/20 text-orange-100 border-orange-300/50',
    baseHeight: 'h-[clamp(3rem,7.5vh,5.5rem)]',
    emoji: '🥉',
  },
};

interface ConfettiPiece {
  left: number;
  delay: number;
  duration: number;
  color: string;
  size: number;
  drift: number;
  rotate: number;
}

const CONFETTI_PIECES: ConfettiPiece[] = [
  { left: 4, delay: 0, duration: 8.5, color: '#f472b6', size: 10, drift: 30, rotate: 30 },
  { left: 11, delay: 2.2, duration: 9.5, color: '#fbbf24', size: 8, drift: -24, rotate: 20 },
  { left: 18, delay: 1.1, duration: 7.8, color: '#38bdf8', size: 11, drift: 18, rotate: 45 },
  { left: 26, delay: 3.4, duration: 10.2, color: '#a78bfa', size: 9, drift: -32, rotate: 25 },
  { left: 34, delay: 0.8, duration: 8.8, color: '#34d399', size: 10, drift: 26, rotate: 40 },
  { left: 43, delay: 2.8, duration: 9.8, color: '#f97316', size: 8, drift: -18, rotate: 15 },
  { left: 52, delay: 1.6, duration: 8.2, color: '#e879f9', size: 12, drift: 24, rotate: 35 },
  { left: 61, delay: 3.9, duration: 10.5, color: '#facc15', size: 9, drift: -28, rotate: 30 },
  { left: 69, delay: 0.4, duration: 9.0, color: '#22d3ee', size: 10, drift: 20, rotate: 50 },
  { left: 77, delay: 2.5, duration: 8.6, color: '#fb7185', size: 9, drift: -22, rotate: 20 },
  { left: 85, delay: 1.3, duration: 9.4, color: '#c084fc', size: 11, drift: 26, rotate: 40 },
  { left: 93, delay: 3.1, duration: 8.0, color: '#f97316', size: 8, drift: -16, rotate: 25 },
  { left: 8, delay: 4.2, duration: 9.2, color: '#fde047', size: 9, drift: 22, rotate: 30 },
  { left: 22, delay: 5.0, duration: 10.0, color: '#60a5fa', size: 10, drift: -26, rotate: 45 },
  { left: 39, delay: 4.6, duration: 8.4, color: '#f472b6', size: 8, drift: 18, rotate: 20 },
  { left: 57, delay: 5.4, duration: 9.6, color: '#4ade80', size: 10, drift: -20, rotate: 35 },
  { left: 73, delay: 4.8, duration: 8.8, color: '#fbbf24', size: 9, drift: 24, rotate: 30 },
  { left: 89, delay: 5.2, duration: 9.8, color: '#a78bfa', size: 8, drift: -18, rotate: 40 },
];

const Confetti: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {CONFETTI_PIECES.map((piece, index) => (
        <motion.span
          key={index}
          className="absolute top-0 rounded-[2px] opacity-80"
          style={{
            left: `${piece.left}%`,
            width: `${piece.size}px`,
            height: `${Math.max(4, piece.size * 0.45)}px`,
            backgroundColor: piece.color,
          }}
          initial={{ y: '-12vh', x: 0, rotate: 0, opacity: 0 }}
          animate={{
            y: '112vh',
            x: piece.drift,
            rotate: 480 + piece.rotate,
            opacity: [0, 0.9, 0.9, 0],
          }}
          transition={{
            duration: piece.duration,
            delay: piece.delay,
            repeat: Infinity,
            ease: 'linear',
          }}
        />
      ))}
    </div>
  );
};

interface PodiumCardProps {
  entry: CeremonyStanding;
  rank: CeremonyPodiumRank;
  index: number;
  tiedCount: number;
  dense: boolean;
  nameById: Map<string, string>;
}

const PodiumCard: React.FC<PodiumCardProps> = ({
  entry,
  rank,
  index,
  tiedCount,
  dense,
  nameById,
}) => {
  const theme = RANK_THEMES[rank];
  const tieNames = entry.tiedWithGroupIds
    .map((groupId) => nameById.get(groupId))
    .filter((name): name is string => Boolean(name));
  const label =
    rank === 1
      ? tiedCount > 1
        ? '¡Campeones!'
        : '¡Gran Campeón!'
      : rank === 2
        ? tiedCount > 1
          ? 'Subcampeones'
          : 'Subcampeón'
        : tiedCount > 1
          ? 'Tercer puesto compartido'
          : 'Tercer puesto';

  return (
    <motion.div
      initial={{ opacity: 0, y: 36, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        delay: 0.08 + index * 0.12,
        type: 'spring',
        stiffness: 150,
        damping: 18,
      }}
      className={`relative w-full rounded-[clamp(0.9rem,1.5vw,1.6rem)] border-2 bg-slate-900/85 backdrop-blur-xl text-center ${
        dense
          ? 'px-[clamp(0.4rem,0.65vw,0.7rem)] py-[clamp(0.35rem,0.65vh,0.65rem)]'
          : 'px-[clamp(0.65rem,1.2vw,1.25rem)] py-[clamp(0.55rem,1.1vh,1rem)]'
      } ${theme.border} ${theme.glow}`}
    >
      {rank === 1 && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-b from-amber-300/15 via-transparent to-fuchsia-500/10"
          animate={{ opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      <div
        className={`relative flex flex-col items-center ${
          dense ? 'gap-[clamp(0.1rem,0.25vh,0.25rem)]' : 'gap-[clamp(0.2rem,0.5vh,0.45rem)]'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5">
          <span
            className="inline-flex items-center justify-center rounded-full font-black text-white shadow-md ring-2 ring-white/25"
            style={{
              backgroundColor: entry.groupColor,
              width: dense
                ? 'clamp(1.05rem,1.5vw,1.65rem)'
                : 'clamp(1.45rem,2.1vw,2.3rem)',
              height: dense
                ? 'clamp(1.05rem,1.5vw,1.65rem)'
                : 'clamp(1.45rem,2.1vw,2.3rem)',
              fontSize: dense
                ? 'clamp(0.4rem,0.58vw,0.62rem)'
                : 'clamp(0.5rem,0.75vw,0.78rem)',
            }}
          >
            {getGroupInitials(entry.groupName)}
          </span>
          <span
            className={`text-[clamp(0.55rem,0.78vw,0.85rem)] font-bold uppercase tracking-wider ${theme.score}`}
          >
            {theme.emoji} {getCeremonyRankLabel(rank)}
          </span>
        </div>

        <h3
          className={`w-full truncate font-black text-white leading-tight ${
            rank === 1 && !dense
              ? 'text-[clamp(1rem,2vw,2.25rem)]'
              : rank === 1
                ? 'text-[clamp(0.78rem,1.25vw,1.45rem)]'
                : dense
                  ? 'text-[clamp(0.72rem,1vw,1.15rem)]'
                  : 'text-[clamp(0.85rem,1.45vw,1.65rem)]'
          }`}
          title={entry.groupName}
        >
          {entry.groupName}
        </h3>

        <p
          className={`font-mono font-black tabular-nums leading-none ${theme.score} ${
            rank === 1 && !dense
              ? 'text-[clamp(1.35rem,3vw,3.4rem)]'
              : dense
                ? 'text-[clamp(0.92rem,1.35vw,1.55rem)]'
                : 'text-[clamp(1.05rem,2.1vw,2.35rem)]'
          }`}
        >
          {entry.score}
          <span className="ml-1 text-[0.45em] font-bold uppercase tracking-wider opacity-80">
            pts
          </span>
        </p>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-full border px-[clamp(0.4rem,0.7vw,0.7rem)] py-0.5 text-[clamp(0.48rem,0.68vw,0.72rem)] font-bold uppercase tracking-wider ${theme.badge}`}
          >
            {label}
          </span>
          {entry.isTied && (
            <span className="inline-flex items-center rounded-full border border-rose-300/50 bg-rose-500/20 px-[clamp(0.4rem,0.7vw,0.7rem)] py-0.5 text-[clamp(0.48rem,0.68vw,0.72rem)] font-bold uppercase tracking-wider text-rose-100">
              Empate
            </span>
          )}
        </div>

        {entry.isTied && tieNames.length > 0 && !dense && (
          <p
            className="w-full truncate text-[clamp(0.48rem,0.66vw,0.7rem)] text-slate-300/90"
            title={`Empate con ${tieNames.join(', ')}`}
          >
            Empata con {tieNames.join(', ')}
          </p>
        )}
      </div>
    </motion.div>
  );
};

interface PodiumColumnProps {
  rank: CeremonyPodiumRank;
  entries: CeremonyStanding[];
  nameById: Map<string, string>;
}

const PodiumColumn: React.FC<PodiumColumnProps> = ({
  rank,
  entries,
  nameById,
}) => {
  const theme = RANK_THEMES[rank];
  const gridColumns =
    entries.length <= 1
      ? 1
      : entries.length === 2
        ? 2
        : entries.length === 4
          ? 2
          : entries.length <= 6
            ? 3
            : 4;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 70, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: 'spring',
        stiffness: 120,
        damping: 18,
        layout: { duration: 0.65, ease: 'easeOut' },
      }}
      className="flex min-w-0 flex-col items-center justify-end"
      style={{
        flex: rank === 1 ? '1.3 1 0' : '1 1 0',
        maxWidth:
          entries.length > 1
            ? rank === 1
              ? 'clamp(16rem, 42vw, 46rem)'
              : 'clamp(14rem, 32vw, 36rem)'
            : rank === 1
              ? 'clamp(13rem, 30vw, 34rem)'
              : 'clamp(11rem, 25vw, 27rem)',
      }}
    >
      <div className="mb-[clamp(0.3rem,0.7vh,0.65rem)] flex flex-col items-center gap-1">
        <motion.span
          className={`text-[clamp(1.2rem,2.4vw,2.7rem)] drop-shadow-lg ${
            rank === 1 ? 'animate-bounce' : ''
          }`}
          initial={{ scale: 0.4, rotate: -18, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ delay: 0.18, type: 'spring', stiffness: 180, damping: 12 }}
        >
          {theme.emoji}
        </motion.span>
        <span
          className={`inline-flex items-center rounded-full border px-[clamp(0.5rem,0.85vw,0.85rem)] py-[clamp(0.15rem,0.3vh,0.3rem)] text-[clamp(0.55rem,0.78vw,0.85rem)] font-bold uppercase tracking-wider ${theme.badge}`}
        >
          {getCeremonyRankLabel(rank)}
          {entries.length > 1 ? ' · Empate' : ''}
        </span>
      </div>

      <div
        className="grid w-full items-stretch gap-[clamp(0.35rem,0.7vw,0.65rem)]"
        style={{
          gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`,
        }}
      >
        {entries.map((entry, index) => (
          <PodiumCard
            key={entry.groupId}
            entry={entry}
            rank={rank}
            index={index}
            tiedCount={entries.length}
            dense={entries.length > 2}
            nameById={nameById}
          />
        ))}
      </div>

      <div
        className={`relative mt-[clamp(0.45rem,0.9vh,0.85rem)] flex w-full items-center justify-center overflow-hidden rounded-t-[clamp(1rem,1.8vw,2rem)] border-x border-t bg-gradient-to-b ${theme.baseGradient} ${theme.baseBorder} ${theme.baseHeight}`}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.35),transparent_55%)]" />
        <span className="relative text-[clamp(1.4rem,3vw,3.4rem)] font-black text-white/90 drop-shadow-md">
          {rank}
        </span>
      </div>
    </motion.div>
  );
};

interface StepIndicatorProps {
  steps: CeremonyRevealStep[];
  visibleCount: number;
  isConcluded: boolean;
}

const StepIndicator: React.FC<StepIndicatorProps> = ({
  steps,
  visibleCount,
  isConcluded,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="relative z-20 flex flex-wrap items-center justify-center gap-[clamp(0.35rem,0.8vw,0.75rem)]"
    >
      {steps.map((step, index) => {
        const isRevealed = index < visibleCount;
        const isActive = index === visibleCount && !isConcluded;
        const theme = RANK_THEMES[step.rank];
        return (
          <React.Fragment key={step.rank}>
            {index > 0 && (
              <span
                aria-hidden="true"
                className={`text-[clamp(0.7rem,1vw,1rem)] font-black ${
                  isRevealed ? 'text-indigo-300' : 'text-slate-700'
                }`}
              >
                →
              </span>
            )}
            <motion.div
              animate={
                isActive
                  ? { scale: [1, 1.06, 1], opacity: 1 }
                  : { scale: 1, opacity: isRevealed ? 1 : 0.45 }
              }
              transition={
                isActive
                  ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.3 }
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-[clamp(0.55rem,0.9vw,0.95rem)] py-[clamp(0.2rem,0.4vh,0.38rem)] text-[clamp(0.55rem,0.78vw,0.85rem)] font-bold uppercase tracking-wider ${
                isRevealed
                  ? theme.badge
                  : isActive
                    ? 'border-indigo-400/70 bg-indigo-500/15 text-indigo-100'
                    : 'border-slate-800 bg-slate-900/60 text-slate-500'
              }`}
            >
              <span>{getCeremonyRankLabel(step.rank)}</span>
              {isRevealed && <span aria-hidden="true">✓</span>}
            </motion.div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

interface CeremonySequenceProps {
  publication: CompetitionResultPublicationRow;
  steps: CeremonyRevealStep[];
  nameById: Map<string, string>;
  onReplay: () => void;
}

const CeremonySequence: React.FC<CeremonySequenceProps> = ({
  publication,
  steps,
  nameById,
  onReplay,
}) => {
  const [visibleCount, setVisibleCount] = useState(0);
  const [isConcluded, setIsConcluded] = useState(false);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  useEffect(() => {
    const sequence = stepsRef.current;
    const timers: number[] = [];

    sequence.forEach((_, index) => {
      timers.push(
        window.setTimeout(() => {
          setVisibleCount(index + 1);
        }, REVEAL_START_DELAY_MS + index * REVEAL_STEP_INTERVAL_MS)
      );
    });

    timers.push(
      window.setTimeout(() => {
        setVisibleCount(sequence.length);
        setIsConcluded(true);
      }, REVEAL_START_DELAY_MS + sequence.length * REVEAL_STEP_INTERVAL_MS)
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const visibleRanks = new Set(
    steps.slice(0, visibleCount).map((step) => step.rank)
  );
  const columns = PODIUM_COLUMN_ORDER.filter((rank) => visibleRanks.has(rank))
    .map((rank) => ({
      rank,
      entries: steps.find((step) => step.rank === rank)?.entries ?? [],
    }))
    .filter((column) => column.entries.length > 0);

  return (
    <section className="relative flex min-h-0 w-full flex-1 flex-col items-center">
      <Confetti />

      <div className="relative z-10 w-full flex flex-col items-center gap-[clamp(0.4rem,0.9vh,0.85rem)]">
        <StepIndicator
          steps={steps}
          visibleCount={visibleCount}
          isConcluded={isConcluded}
        />
      </div>

      <div className="relative z-10 flex min-h-0 w-full flex-1 items-end justify-center gap-[clamp(0.45rem,1.4vw,1.6rem)] px-[clamp(0.25rem,1.5vw,1.75rem)] pt-[clamp(0.5rem,1.3vh,1.2rem)] pb-[clamp(0.75rem,2vh,1.75rem)]">
        <AnimatePresence>
          {visibleCount === 0 && (
            <motion.div
              key="ceremony-intro"
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.08, filter: 'blur(8px)' }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-4"
            >
              <motion.span
                className="mb-[clamp(0.4rem,1vh,0.9rem)] inline-flex items-center gap-2 rounded-full border border-fuchsia-400/50 bg-fuchsia-500/15 px-[clamp(0.7rem,1.2vw,1.2rem)] py-[clamp(0.25rem,0.5vh,0.45rem)] text-[clamp(0.6rem,0.85vw,0.9rem)] font-bold uppercase tracking-[0.25em] text-fuchsia-200"
                animate={{ opacity: [0.7, 1, 0.7] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              >
                ✨ Gran Final ✨
              </motion.span>
              <h2 className="text-[clamp(2rem,5.2vw,5.5rem)] font-black leading-none tracking-tight bg-gradient-to-r from-amber-200 via-fuchsia-200 to-cyan-200 bg-clip-text text-transparent drop-shadow-2xl">
                Ceremonia de Premiación
              </h2>
              <p className="mt-[clamp(0.45rem,1vh,0.9rem)] text-[clamp(0.75rem,1.15vw,1.25rem)] font-semibold text-slate-300">
                Revelando el podio oficial en unos instantes…
              </p>
              <p className="mt-2 text-[clamp(0.55rem,0.78vw,0.82rem)] font-mono text-slate-500">
                Publicación oficial N.º {publication.publication_number} ·{' '}
                {formatDateTime(publication.published_at)}
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {columns.map((column) => (
          <PodiumColumn
            key={column.rank}
            rank={column.rank}
            entries={column.entries}
            nameById={nameById}
          />
        ))}
      </div>

      <AnimatePresence>
        {isConcluded && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute bottom-0 right-0 z-30 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={onReplay}
              className="rounded-full border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-[clamp(0.52rem,0.7vw,0.72rem)] font-semibold text-slate-300 opacity-60 backdrop-blur-sm transition hover:opacity-100 hover:text-white hover:border-fuchsia-500/60 cursor-pointer"
              title="Reproducir nuevamente la secuencia de premiación"
            >
              ↻ Repetir ceremonia
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export const CeremonyDisplayPage: React.FC = () => {
  const {
    competition,
    publication,
    results,
    connectionState,
    isLoading,
    error,
  } = useCeremonyScoreboard();

  const [runId, setRunId] = useState(0);

  const connectionMeta = getDisplayConnectionMeta(connectionState);

  const standings = useMemo(
    () => buildCeremonyStandingsFromResults(results),
    [results]
  );

  const steps = useMemo(() => {
    if (results.length === 0) return [];
    return getCeremonyRevealSteps(buildCeremonyPodium(standings));
  }, [results.length, standings]);

  const nameById = useMemo(
    () => new Map(standings.map((entry) => [entry.groupId, entry.groupName])),
    [standings]
  );

  const resultsSignature = useMemo(
    () =>
      results
        .map(
          (result) =>
            `${result.id}:${result.group_id}:${result.final_score}:${result.rank}:${result.is_tied}:${result.tied_with_group_ids.join(',')}`
        )
        .join('|'),
    [results]
  );

  const hasPublishedResults = Boolean(publication && results.length > 0);
  const sequenceKey = publication
    ? `${publication.id}:${resultsSignature}:${runId}`
    : 'waiting';

  const subtitle = publication
    ? `${competition?.name ?? 'Cena de Gala Juvenil'} · Publicación oficial N.º ${
        publication.publication_number
      }`
    : `${competition?.name ?? 'Cena de Gala Juvenil'} · Esperando publicación oficial`;

  const tickerMessage = publication
    ? `Ceremonia oficial · Versión N.º ${publication.publication_number} publicada el ${formatDateTime(
        publication.published_at
      )} · Las puntuaciones posteriores no modifican esta copia.`
    : 'Esperando la publicación autorizada de resultados…';

  const tickerMeta = `${connectionMeta.label} · ${
    competition?.name ?? 'Scoreboard Juvenil'
  }`;

  return (
    <div className="w-full h-full min-h-0 flex flex-col overflow-hidden">
      <ObsHeader
        title="Ceremonia de Premiación"
        subtitle={subtitle}
        connectionLabel={connectionMeta.label}
        connectionTone={connectionMeta.tone}
      />

      <div className="relative flex-1 min-h-0 w-full py-[clamp(0.55rem,1.1vh,1rem)] overflow-hidden">
        {isLoading && !publication ? (
          <div className="h-full min-h-0 flex items-center justify-center">
            <LoadingScreen
              message="Preparando ceremonia…"
              submessage="Comprobando la publicación oficial de resultados"
            />
          </div>
        ) : !hasPublishedResults ? (
          <div className="h-full min-h-0 flex items-center justify-center">
            <div className="relative max-w-2xl w-full rounded-[clamp(1.25rem,2vw,2rem)] border border-slate-800/90 bg-slate-900/55 px-[clamp(1.25rem,3vw,3rem)] py-[clamp(1.5rem,4vh,3rem)] text-center backdrop-blur-md shadow-2xl overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-fuchsia-600/20 blur-3xl"
              />
              <div className="relative">
                <motion.div
                  animate={{ scale: [1, 1.05, 1] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="mx-auto mb-[clamp(0.75rem,1.8vh,1.4rem)] flex h-[clamp(3.2rem,5vw,5rem)] w-[clamp(3.2rem,5vw,5rem)] items-center justify-center rounded-[clamp(1rem,1.6vw,1.6rem)] border border-fuchsia-500/40 bg-gradient-to-br from-indigo-600/30 via-fuchsia-600/25 to-amber-500/20 text-[clamp(1.4rem,2.4vw,2.4rem)] shadow-lg"
                >
                  🔒
                </motion.div>
                <p className="text-[clamp(0.58rem,0.8vw,0.82rem)] font-bold uppercase tracking-[0.25em] text-fuchsia-300/90">
                  Resultados protegidos
                </p>
                <h2 className="mt-2 text-[clamp(1.5rem,3.3vw,3.2rem)] font-black leading-tight text-white">
                  Resultados aún no publicados
                </h2>
                <p className="mx-auto mt-[clamp(0.5rem,1.2vh,1rem)] max-w-xl text-[clamp(0.72rem,1.05vw,1.1rem)] text-slate-300">
                  La ceremonia revelará el podio automáticamente cuando un
                  administrador publique la clasificación oficial. No se muestran
                  posiciones ni puntajes antes de esa autorización.
                </p>
                {error && (
                  <p
                    role="alert"
                    className="mx-auto mt-3 max-w-xl rounded-xl border border-amber-800/70 bg-amber-950/40 px-3 py-2 text-[clamp(0.58rem,0.78vw,0.78rem)] text-amber-200"
                  >
                    {error}
                  </p>
                )}
                {!isLoading && !error && (
                  <p className="mt-3 text-[clamp(0.55rem,0.75vw,0.78rem)] font-mono text-slate-500">
                    Esperando sincronización con la publicación oficial…
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <CeremonySequence
            key={sequenceKey}
            publication={publication!}
            steps={steps}
            nameById={nameById}
            onReplay={() => setRunId((value) => value + 1)}
          />
        )}
      </div>

      <DisplayTicker message={tickerMessage} meta={tickerMeta} />
    </div>
  );
};
