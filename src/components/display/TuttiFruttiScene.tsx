import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { TuttiFruttiDisplayState } from '@/types/tuttiFrutti';
import {
  buildGroupAnswerSlides,
  calculateTuttiRanking,
  getRandomLetter,
  resolveActiveAnswerSlideIndex,
  resolveTuttiCountdown,
  resolveTuttiTimer,
} from '@/domain/tuttiFrutti';
import { LoadingScreen } from '@/components/common';

export interface TuttiFruttiSceneProps {
  state: TuttiFruttiDisplayState | null;
  clockOffsetMs: number;
  isLoading: boolean;
  error: string | null;
}

function answerScoreClasses(score: number): string {
  if (score >= 100) return 'border-salvia/60 bg-salvia/15 text-salvia';
  if (score >= 50) return 'border-arena/60 bg-arena/15 text-arena';
  return 'border-line bg-surface-2 text-muted';
}

export const TuttiFruttiScene: React.FC<TuttiFruttiSceneProps> = ({
  state,
  clockOffsetMs,
  isLoading,
  error,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [rouletteLetter, setRouletteLetter] = useState<string>(() =>
    getRandomLetter()
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, []);

  const round = state?.round ?? null;
  const match = state?.match ?? null;
  const groups = useMemo(() => state?.groups ?? [], [state?.groups]);
  const sections = useMemo(() => state?.sections ?? [], [state?.sections]);
  const submissions = useMemo(
    () => state?.submissions ?? [],
    [state?.submissions]
  );
  const answerSlides = useMemo(
    () => buildGroupAnswerSlides(groups, sections, submissions),
    [groups, sections, submissions]
  );
  const roundScores = useMemo(
    () => state?.roundScores ?? [],
    [state?.roundScores]
  );
  const activeAnswerSlideIndex = resolveActiveAnswerSlideIndex(
    answerSlides,
    round?.review_group_id ?? null
  );
  const isLetterPhase = round?.status === 'letter';

  useEffect(() => {
    if (!isLetterPhase) return;
    setRouletteLetter(getRandomLetter());
    const interval = window.setInterval(() => {
      setRouletteLetter(getRandomLetter());
    }, 75);
    return () => window.clearInterval(interval);
  }, [isLetterPhase]);

  const timer = useMemo(
    () =>
      resolveTuttiTimer(
        round?.ends_at ?? null,
        round?.finish_count ?? 0,
        clockOffsetMs,
        nowMs,
        round?.duration_seconds ?? 120
      ),
    [
      clockOffsetMs,
      nowMs,
      round?.duration_seconds,
      round?.ends_at,
      round?.finish_count,
    ]
  );

  const countdown = useMemo(
    () =>
      resolveTuttiCountdown(
        round?.starts_at ?? null,
        clockOffsetMs,
        nowMs
      ),
    [clockOffsetMs, nowMs, round?.starts_at]
  );

  const submissionsByGroup = useMemo(() => {
    const map = new Map<
      string,
      { finishOrder: number; totalScore: number }
    >();
    for (const submission of submissions) {
      const totalScore = Object.values(submission.answers).reduce(
        (sum, answer) => sum + answer.score,
        0
      );
      map.set(submission.groupId, {
        finishOrder: submission.finishOrder,
        totalScore,
      });
    }
    return map;
  }, [submissions]);

  const roundRankings = useMemo(() => {
    const rows = groups.map((group) => {
      const submission = submissionsByGroup.get(group.groupId);
      const score = submission?.totalScore ?? 0;
      return {
        groupId: group.groupId,
        groupName: group.groupName,
        groupColor: group.groupColor,
        roundScore: score,
        matchScore: score,
      };
    });
    return calculateTuttiRanking(rows, 'round');
  }, [groups, submissionsByGroup]);

  const matchTotalByGroup = useMemo(() => {
    const totals = new Map<string, number>();
    for (const group of groups) totals.set(group.groupId, 0);
    for (const row of roundScores) {
      totals.set(row.groupId, (totals.get(row.groupId) ?? 0) + row.roundScore);
    }
    return totals;
  }, [groups, roundScores]);

  const matchRankings = useMemo(() => {
    const rows = groups.map((group) => {
      const submission = submissionsByGroup.get(group.groupId);
      const roundScore = submission?.totalScore ?? 0;
      return {
        groupId: group.groupId,
        groupName: group.groupName,
        groupColor: group.groupColor,
        roundScore,
        matchScore: matchTotalByGroup.get(group.groupId) ?? 0,
      };
    });
    return calculateTuttiRanking(rows, 'match');
  }, [groups, matchTotalByGroup, submissionsByGroup]);

  if (!state) {
    if (isLoading || !error) {
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <LoadingScreen
            message="Cargando Tutti Frutti…"
            submessage="Sincronizando ronda, letra y respuestas"
          />
        </div>
      );
    }
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4">
        <div className="max-w-xl space-y-2 rounded-3xl border border-terracota/50 bg-terracota/10 px-6 py-6 text-center">
          <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-ink">
            No se pudo cargar Tutti Frutti
          </p>
          <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-muted">
            {error ?? 'La proyección reintentará conectarse automáticamente.'}
          </p>
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4">
        <div className="max-w-2xl space-y-2 rounded-3xl border border-line bg-surface/70 px-7 py-7 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-arena/40 bg-arena/10 text-3xl">
            🎉
          </div>
          <p className="text-[clamp(1.1rem,2vw,1.7rem)] font-black text-ink">
            Tutti Frutti en espera
          </p>
          <p className="text-[clamp(0.7rem,0.95vw,0.95rem)] text-muted">
            El operador iniciará la partida cuando los grupos estén listos.
          </p>
        </div>
      </div>
    );
  }

  if (!round) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4">
        <div className="max-w-2xl space-y-2 rounded-3xl border border-arena/40 bg-surface/70 px-7 py-7 text-center">
          <div className="text-4xl">🎲</div>
          <p className="text-[clamp(1.1rem,2vw,1.7rem)] font-black text-ink">
            {match.name}
          </p>
          <p className="text-[clamp(0.7rem,0.95vw,0.95rem)] text-muted">
            Preparando la primera ronda…
          </p>
        </div>
      </div>
    );
  }

  if (round.status === 'letter') {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
        <p className="text-[clamp(0.65rem,1vw,1rem)] font-bold uppercase tracking-[0.35em] text-muted">
          {match.name} · Ronda #{round.round_number}
        </p>
        <div className="flex h-[clamp(7rem,26vh,14rem)] items-center justify-center">
          <AnimatePresence mode="popLayout">
            <motion.span
              key={rouletteLetter}
              initial={{ opacity: 0.35, scale: 0.82, rotateX: 35 }}
              animate={{ opacity: 1, scale: 1, rotateX: 0 }}
              exit={{ opacity: 0, scale: 1.15 }}
              transition={{ duration: 0.11 }}
              className="font-black leading-none text-arena text-[clamp(6rem,20vw,14rem)]"
            >
              {rouletteLetter}
            </motion.span>
          </AnimatePresence>
        </div>
        <p className="text-[clamp(0.85rem,1.4vw,1.25rem)] font-black text-ink">
          Sorteando la letra…
        </p>
        <p className="text-[clamp(0.6rem,0.85vw,0.85rem)] text-muted">
          El operador detendrá la ruleta
        </p>
      </div>
    );
  }

  if (round.status === 'reveal') {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(0.5rem,1.2vh,1.1rem)] overflow-y-auto px-4 py-2 text-center">
        <p className="text-[clamp(0.65rem,1vw,1rem)] font-bold uppercase tracking-[0.35em] text-muted">
          {match.name} · Ronda #{round.round_number}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-[clamp(0.8rem,2vw,1.8rem)]">
          <motion.div
            key={`${round.id}-${round.letter}`}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 18 }}
            className="flex h-[clamp(5.5rem,18vh,10rem)] w-[clamp(5.5rem,18vh,10rem)] items-center justify-center rounded-3xl border-2 border-arena/60 bg-arena/10"
          >
            <span className="font-black leading-none text-arena text-[clamp(4rem,14vw,8.5rem)]">
              {round.letter}
            </span>
          </motion.div>
          <div className="text-left">
            <p className="text-[clamp(0.6rem,0.85vw,0.85rem)] font-bold uppercase tracking-[0.3em] text-muted">
              Letra fijada
            </p>
            <p className="text-[clamp(1.1rem,2vw,1.8rem)] font-black text-ink">
              Secciones a completar
            </p>
            <p className="text-[clamp(0.62rem,0.85vw,0.85rem)] text-muted">
              El operador iniciará la cuenta regresiva 3, 2, 1
            </p>
          </div>
        </div>

        <ol className="grid w-full max-w-5xl grid-cols-1 gap-[clamp(0.35rem,0.8vw,0.7rem)] sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((section, index) => (
            <motion.li
              key={section.id}
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{
                delay: index * 0.18,
                type: 'spring',
                stiffness: 210,
                damping: 20,
              }}
              className="flex items-center gap-2 rounded-2xl border border-arena/40 bg-surface/85 px-[clamp(0.6rem,1.1vw,1rem)] py-[clamp(0.45rem,1vh,0.8rem)] text-left"
            >
              <span className="flex h-[clamp(1.7rem,3.2vh,2.4rem)] w-[clamp(1.7rem,3.2vh,2.4rem)] shrink-0 items-center justify-center rounded-xl bg-arena/20 font-mono text-[clamp(0.65rem,0.95vw,0.95rem)] font-black text-arena">
                {index + 1}
              </span>
              <span className="min-w-0 text-[clamp(0.68rem,1.05vw,1.05rem)] font-bold leading-tight text-ink">
                {section.name}
              </span>
            </motion.li>
          ))}
        </ol>

        <p className="rounded-full border border-line bg-surface/80 px-4 py-1.5 text-[clamp(0.58rem,0.82vw,0.82rem)] font-semibold text-muted">
          🔒 Campos bloqueados hasta que termine la cuenta regresiva
        </p>
      </div>
    );
  }

  if (round.status === 'playing') {
    if (countdown.isCountingDown) {
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(0.6rem,1.4vh,1.2rem)] overflow-y-auto px-4 py-2 text-center">
          <p className="text-[clamp(0.65rem,1vw,1rem)] font-bold uppercase tracking-[0.35em] text-muted">
            {match.name} · Ronda #{round.round_number}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-[clamp(0.8rem,2vw,1.8rem)]">
            <div className="flex h-[clamp(5rem,16vh,9rem)] w-[clamp(5rem,16vh,9rem)] items-center justify-center rounded-3xl border-2 border-arena/60 bg-arena/10">
              <span className="font-black leading-none text-arena text-[clamp(3.5rem,12vw,7.5rem)]">
                {round.letter}
              </span>
            </div>
            <div className="text-center sm:text-left">
              <p className="text-[clamp(0.65rem,1vw,1rem)] font-bold uppercase tracking-[0.3em] text-muted">
                La ronda comienza en
              </p>
              <AnimatePresence mode="popLayout">
                <motion.span
                  key={countdown.seconds}
                  initial={{ opacity: 0, scale: 0.45 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.45 }}
                  transition={{ duration: 0.22 }}
                  className="block font-black leading-none text-arena text-[clamp(5rem,18vw,12rem)]"
                >
                  {countdown.seconds}
                </motion.span>
              </AnimatePresence>
              <p className="text-[clamp(0.62rem,0.9vw,0.9rem)] font-semibold text-muted">
                Los campos se activarán al llegar a 0
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-[clamp(0.3rem,0.6vw,0.6rem)]">
            {sections.map((section, index) => (
              <span
                key={section.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3 py-1 text-[clamp(0.58rem,0.85vw,0.85rem)] font-semibold text-ink"
              >
                <span className="font-mono font-black text-arena">
                  {index + 1}
                </span>
                {section.name}
              </span>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-[clamp(0.5rem,1.1vh,1rem)] overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface/85 px-4 py-2">
          <div className="min-w-0">
            <p className="truncate text-[clamp(0.85rem,1.4vw,1.25rem)] font-black text-ink">
              {match.name}
            </p>
            <p className="text-[clamp(0.55rem,0.78vw,0.78rem)] font-semibold text-muted">
              Ronda #{round.round_number} · 7 secciones
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-arena/50 bg-arena/10 px-3 py-1 text-[clamp(0.6rem,0.85vw,0.85rem)] font-black text-arena">
              x{timer.multiplier}
            </span>
            <span className="text-[clamp(0.55rem,0.78vw,0.78rem)] font-semibold text-muted">
              {round.finish_count} envío(s) · cada envío acelera x2 el
              temporizador
            </span>
          </div>
        </div>

        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-[clamp(0.6rem,1.2vw,1.2rem)]">
          <motion.div
            key={`${round.id}-${round.letter}`}
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 18 }}
            className="flex min-h-[clamp(7rem,22vh,13rem)] flex-col items-center justify-center rounded-3xl border-2 border-arena/60 bg-arena/10 px-[clamp(1.2rem,3vw,3rem)]"
          >
            <span className="text-[clamp(0.55rem,0.8vw,0.8rem)] font-bold uppercase tracking-[0.3em] text-muted">
              Letra
            </span>
            <span className="font-black leading-none text-arena text-[clamp(5rem,17vw,12rem)]">
              {round.letter}
            </span>
          </motion.div>

          <div className="flex flex-col justify-between gap-[clamp(0.5rem,1vh,0.9rem)] rounded-3xl border border-line bg-surface/85 px-[clamp(0.8rem,1.6vw,1.5rem)] py-[clamp(0.6rem,1.2vh,1rem)]">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[clamp(0.55rem,0.8vw,0.8rem)] font-bold uppercase tracking-[0.25em] text-muted">
                  Tiempo restante
                </p>
                <p
                  className={`font-mono font-black leading-none tabular-nums text-[clamp(3rem,10vw,7.5rem)] ${
                    timer.isExpired ? 'text-terracota' : 'text-ink'
                  }`}
                >
                  {timer.formattedTime}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[clamp(0.55rem,0.8vw,0.8rem)] font-bold uppercase tracking-[0.25em] text-muted">
                  Envíos
                </p>
                <p className="font-mono text-[clamp(1.5rem,4vw,3rem)] font-black leading-none text-arena">
                  {submissions.length}
                  <span className="text-[clamp(0.8rem,1.5vw,1.4rem)] text-muted">
                    /{groups.length}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {groups.map((group) => {
                const sent = submissionsByGroup.get(group.groupId);
                return (
                  <span
                    key={group.groupId}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-[clamp(0.4rem,0.75vw,0.75rem)] py-1 text-[clamp(0.55rem,0.82vw,0.82rem)] font-bold ${
                      sent
                        ? 'border-salvia/55 bg-salvia/15 text-ink'
                        : 'border-line bg-surface-2 text-muted'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: group.groupColor }}
                    />
                    <span className="max-w-[10rem] truncate" title={group.groupName}>
                      {group.groupName}
                    </span>
                    {sent ? ` ✓ #${sent.finishOrder}` : ' …'}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-[clamp(0.35rem,0.7vw,0.75rem)] sm:grid-cols-3 lg:grid-cols-4">
          {sections.map((section, index) => (
            <motion.div
              key={section.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
              className="flex min-h-[clamp(2.6rem,7vh,4.2rem)] items-center gap-2 rounded-2xl border border-line bg-surface/85 px-3 py-2"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-arena/20 font-mono text-[clamp(0.6rem,0.85vw,0.85rem)] font-black text-arena">
                {index + 1}
              </span>
              <span className="min-w-0 text-[clamp(0.68rem,1.05vw,1.05rem)] font-bold leading-tight text-ink">
                {section.name}
              </span>
            </motion.div>
          ))}
        </div>

        {timer.isExpired && (
          <p className="rounded-2xl border border-terracota/50 bg-terracota/10 px-4 py-2 text-center text-[clamp(0.65rem,0.95vw,0.95rem)] font-black uppercase tracking-widest text-terracota">
            ⏱ Tiempo agotado · esperando cierre de ronda
          </p>
        )}
      </div>
    );
  }

  if (round.status === 'review' || round.status === 'results') {
    const isResults = round.status === 'results';
    const activeIndex = activeAnswerSlideIndex;
    const activeSlide = answerSlides[activeIndex] ?? null;
    const activeRoundScore = activeSlide?.totalScore ?? 0;
    const activeMatchTotal = activeSlide
      ? (matchTotalByGroup.get(activeSlide.groupId) ?? 0)
      : 0;
    const displayRankings = isResults ? matchRankings : roundRankings;

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-[clamp(0.45rem,1vh,0.9rem)] overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/85 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-[clamp(3rem,8.5vh,5rem)] w-[clamp(3rem,8.5vh,5rem)] items-center justify-center rounded-2xl border-2 border-arena/60 bg-arena/10">
              <span className="font-black leading-none text-arena text-[clamp(2rem,6vw,4.2rem)]">
                {round.letter}
              </span>
            </div>
            <div>
              <p className="text-[clamp(0.58rem,0.82vw,0.82rem)] font-bold uppercase tracking-[0.25em] text-muted">
                {match.name} · Ronda #{round.round_number}
              </p>
              <p className="text-[clamp(0.9rem,1.65vw,1.45rem)] font-black leading-tight text-ink">
                {isResults
                  ? 'Resultados y respuestas de la ronda'
                  : 'Respuestas de los grupos · revisión en curso'}
              </p>
              <p className="text-[clamp(0.58rem,0.82vw,0.82rem)] text-muted">
                {submissions.length} / {groups.length} grupos enviaron
                {isResults ? '' : ' · puntuando 0 / +50 / +100'}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full border px-3 py-1 text-[clamp(0.58rem,0.82vw,0.82rem)] font-black ${
              isResults
                ? 'border-salvia/60 bg-salvia/15 text-salvia'
                : 'border-azulgris/60 bg-azulgris/15 text-azulgris'
            }`}
          >
            {isResults ? 'Publicado' : 'En revisión'}
          </span>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-[clamp(0.45rem,1vh,0.9rem)] lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <section className="flex min-h-0 flex-col gap-[clamp(0.4rem,0.85vh,0.8rem)] rounded-2xl border border-arena/40 bg-surface/85 p-[clamp(0.6rem,1.1vw,1.1rem)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-[clamp(1.3rem,2.3vw,2.1rem)] w-[clamp(1.3rem,2.3vw,2.1rem)] shrink-0 rounded-xl border border-line"
                  style={{
                    backgroundColor: activeSlide?.groupColor ?? '#647475',
                  }}
                />
                <div className="min-w-0">
                  <p className="truncate text-[clamp(0.85rem,1.5vw,1.45rem)] font-black leading-tight text-ink">
                    {activeSlide?.groupName ?? 'Sin grupos'}
                  </p>
                  <p className="text-[clamp(0.55rem,0.78vw,0.78rem)] font-semibold text-muted">
                    {activeSlide?.hasSubmission
                      ? isResults
                        ? `Envío #${activeSlide.finishOrder} · Ronda +${activeRoundScore} pts · Total ${activeMatchTotal} pts`
                        : `Envío #${activeSlide.finishOrder} · Ronda ${activeRoundScore} pts`
                      : 'Sin envío en esta ronda'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono text-[clamp(0.56rem,0.78vw,0.78rem)] font-black text-muted">
                  Grupo {answerSlides.length > 0 ? activeIndex + 1 : 0} /{' '}
                  {answerSlides.length}
                </span>
                <span className="hidden rounded-full border border-azulgris/40 bg-azulgris/10 px-2.5 py-1 text-[clamp(0.52rem,0.72vw,0.72rem)] font-bold text-muted sm:inline">
                  Seleccionado por el operador
                </span>
              </div>
            </div>

            {activeSlide?.hasSubmission ? (
              <div className="grid grid-cols-1 gap-[clamp(0.3rem,0.65vw,0.65rem)] sm:grid-cols-2">
                {activeSlide.answers.map((answer, index) => (
                  <motion.div
                    key={`${activeSlide.groupId}-${answer.roundSectionId}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                    className="flex flex-col gap-1 rounded-xl border border-line bg-bg/55 px-[clamp(0.55rem,0.9vw,0.9rem)] py-[clamp(0.35rem,0.75vh,0.65rem)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p
                        title={answer.sectionName}
                        className="min-w-0 truncate text-[clamp(0.52rem,0.76vw,0.78rem)] font-bold uppercase tracking-wide text-muted"
                      >
                        {index + 1}. {answer.sectionName}
                      </p>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[clamp(0.52rem,0.74vw,0.76rem)] font-black ${answerScoreClasses(answer.score)}`}
                      >
                        {answer.score} pts
                      </span>
                    </div>
                    <p
                      className={`break-words text-[clamp(0.72rem,1.18vw,1.18rem)] leading-snug ${
                        answer.answerText.trim()
                          ? 'font-black text-ink'
                          : 'font-semibold italic text-muted/70'
                      }`}
                    >
                      {answer.answerText.trim()
                        ? answer.answerText
                        : '(sin respuesta)'}
                    </p>
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-bg/35 px-4 py-6 text-center">
                <span className="text-3xl">📭</span>
                <p className="text-[clamp(0.82rem,1.3vw,1.25rem)] font-black text-ink">
                  Sin respuestas de este grupo
                </p>
                <p className="text-[clamp(0.58rem,0.82vw,0.82rem)] text-muted">
                  El grupo no envió respuestas en esta ronda.
                </p>
              </div>
            )}

            {answerSlides.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {answerSlides.map((slide, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <span
                      key={slide.groupId}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-[clamp(0.4rem,0.7vw,0.65rem)] py-1 text-[clamp(0.5rem,0.72vw,0.74rem)] font-bold ${
                        isActive
                          ? 'border-arena bg-arena/15 text-ink'
                          : 'border-line bg-bg/50 text-muted'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: slide.groupColor }}
                      />
                      <span className="max-w-[8rem] truncate">
                        {slide.groupName}
                      </span>
                      <span>{slide.hasSubmission ? '✓' : '·'}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="flex min-h-0 flex-col gap-2 rounded-2xl border border-line bg-surface/85 p-[clamp(0.6rem,1.1vw,1.1rem)]">
            <div>
              <p className="text-[clamp(0.55rem,0.78vw,0.78rem)] font-bold uppercase tracking-[0.25em] text-muted">
                {isResults ? 'Acumulado Tutti Frutti' : 'Puntuación en vivo'}
              </p>
              <p className="text-[clamp(0.78rem,1.15vw,1.15rem)] font-black text-ink">
                {isResults
                  ? 'Puntos totales de la partida'
                  : 'Puntos de esta ronda'}
              </p>
              <p className="text-[clamp(0.52rem,0.72vw,0.72rem)] font-semibold text-muted">
                {isResults
                  ? 'Suma acumulada de las rondas publicadas'
                  : 'Puntos obtenidos en esta ronda'}
              </p>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {displayRankings.map((row) => {
                const hasSubmitted = submissionsByGroup.has(row.groupId);
                const roundPoints =
                  submissionsByGroup.get(row.groupId)?.totalScore ?? 0;
                const shownPoints = isResults
                  ? row.matchScore
                  : row.roundScore;
                const medal =
                  row.rank === 1
                    ? '🥇'
                    : row.rank === 2
                      ? '🥈'
                      : row.rank === 3
                        ? '🥉'
                        : `${row.rank}°`;
                return (
                  <motion.div
                    key={row.groupId}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-[clamp(0.5rem,0.85vw,0.85rem)] py-[clamp(0.35rem,0.8vh,0.65rem)] ${
                      row.rank === 1
                        ? 'border-arena/70 bg-arena/10'
                        : hasSubmitted
                          ? 'border-line bg-surface/85'
                          : 'border-line/60 bg-surface/50 opacity-75'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-[clamp(1.5rem,2.3vw,2.4rem)] shrink-0 text-center text-[clamp(0.72rem,1.2vw,1.3rem)] font-black text-arena">
                        {medal}
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-[clamp(0.8rem,1.5vw,1.5rem)] w-[clamp(0.8rem,1.5vw,1.5rem)] shrink-0 rounded-lg border border-line"
                        style={{ backgroundColor: row.groupColor }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[clamp(0.72rem,1.1vw,1.15rem)] font-black leading-tight text-ink">
                          {row.groupName}
                        </p>
                        <p className="text-[clamp(0.5rem,0.7vw,0.72rem)] font-semibold text-muted">
                          {isResults
                            ? `Ronda +${roundPoints} pts${hasSubmitted ? '' : ' · Sin envío'}`
                            : hasSubmitted
                              ? 'Con respuestas'
                              : 'Sin envío'}
                          {row.isTied ? ' · Empate' : ''}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[clamp(0.95rem,1.9vw,1.85rem)] font-black leading-none text-arena">
                      {shownPoints}
                      <span className="ml-1 text-[clamp(0.5rem,0.72vw,0.75rem)] font-bold text-muted">
                        pts
                      </span>
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-4">
      <div className="max-w-xl space-y-2 rounded-3xl border border-line bg-surface/70 px-6 py-6 text-center">
        <div className="text-3xl">⏸</div>
        <p className="text-[clamp(1rem,1.5vw,1.35rem)] font-black text-ink">
          Ronda cancelada
        </p>
        <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-muted">
          Esperando la siguiente ronda de {match.name}.
        </p>
      </div>
    </div>
  );
};
