import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type {
  TuttiFruttiMatchGroupInfo,
  TuttiFruttiRoundSectionInfo,
  TuttiFruttiScore,
  TuttiFruttiSubmissionInfo,
} from '@/types/tuttiFrutti';
import {
  buildGroupAnswerSlides,
  calculateTuttiRanking,
  formatTuttiSummaryClipboard,
  getRandomLetter,
  getWrappedCarouselIndex,
  matchesStartingLetter,
  resolveTuttiCountdown,
  resolveTuttiTimer,
} from '@/domain/tuttiFrutti';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingScreen,
  Modal,
} from '@/components/common';
import { useTuttiFruttiAdmin } from '@/hooks';
import { copyTextToClipboard, formatDateTime, formatTimestamp } from '@/utils';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

const SECTION_MIN_ACTIVE = 7;

function feedbackClasses(type: Feedback['type']): string {
  return type === 'success'
    ? 'border-salvia/50 bg-salvia/10 text-salvia'
    : 'border-terracota/60 bg-terracota/10 text-terracota';
}

function scoreButtonClasses(active: boolean, tone: 'neutral' | 'fifty' | 'hundred'): string {
  const activeStyles =
    tone === 'hundred'
      ? 'border-salvia bg-salvia text-bg'
      : tone === 'fifty'
        ? 'border-arena bg-arena text-bg'
        : 'border-azulgris bg-azulgris text-bg';
  const idleStyles =
    'border-line bg-surface-2 text-muted hover:border-arena/50 hover:text-ink';
  return `min-h-10 min-w-14 rounded-lg border px-2.5 text-xs font-black transition-colors ${
    active ? activeStyles : idleStyles
  }`;
}

export const AdminTuttiFruttiPage: React.FC = () => {
  const {
    adminState,
    isLoading,
    isActing,
    error,
    clockOffsetMs,
    canOperate,
    refresh,
    createSection,
    updateSection,
    deleteSection,
    createMatch,
    startRound,
    lockRound,
    beginRound,
    setReviewGroup,
    finishRound,
    scoreAnswer,
    publishRound,
    finishMatch,
    setScene,
  } = useTuttiFruttiAdmin();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [sectionName, setSectionName] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [matchName, setMatchName] = useState('Tutti Frutti');
  const [rouletteLetter, setRouletteLetter] = useState<string>(() =>
    getRandomLetter()
  );
  const [isFinishMatchOpen, setIsFinishMatchOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [selectedReviewGroupId, setSelectedReviewGroupId] = useState<
    string | null
  >(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);
  const copiedTimerRef = useRef<number | undefined>(undefined);

  const showFeedback = useCallback((type: Feedback['type'], message: string) => {
    setFeedback({ type, message });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 4500);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => {
      window.clearInterval(interval);
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const match = adminState?.match ?? null;
  const round = adminState?.round ?? null;
  const sections = useMemo(
    () => adminState?.sections ?? [],
    [adminState?.sections]
  );
  const roundSections = useMemo<TuttiFruttiRoundSectionInfo[]>(
    () => adminState?.roundSections ?? [],
    [adminState?.roundSections]
  );
  const groups = useMemo<TuttiFruttiMatchGroupInfo[]>(
    () => adminState?.groups ?? [],
    [adminState?.groups]
  );
  const submissions = useMemo<TuttiFruttiSubmissionInfo[]>(
    () => adminState?.submissions ?? [],
    [adminState?.submissions]
  );
  const reviewSlides = useMemo(
    () => buildGroupAnswerSlides(groups, roundSections, submissions),
    [groups, roundSections, submissions]
  );
  const selectedReviewSlide = useMemo(() => {
    if (reviewSlides.length === 0) return null;
    if (selectedReviewGroupId) {
      const explicit = reviewSlides.find(
        (slide) => slide.groupId === selectedReviewGroupId
      );
      if (explicit) return explicit;
    }
    return (
      reviewSlides.find((slide) => slide.hasSubmission) ??
      reviewSlides[0] ??
      null
    );
  }, [reviewSlides, selectedReviewGroupId]);
  const selectedReviewIndex = selectedReviewSlide
    ? reviewSlides.findIndex(
        (slide) => slide.groupId === selectedReviewSlide.groupId
      )
    : -1;

  useEffect(() => {
    setSelectedReviewGroupId(round?.review_group_id ?? null);
  }, [round?.id, round?.status, round?.review_group_id]);

  const activeSectionsCount = useMemo(
    () => sections.filter((section) => section.is_active).length,
    [sections]
  );
  const isMatchActive = match?.status === 'active';
  const isLetterPhase = isMatchActive && round?.status === 'letter';

  useEffect(() => {
    if (!isLetterPhase) return;
    setRouletteLetter(getRandomLetter());
    const interval = window.setInterval(() => {
      setRouletteLetter(getRandomLetter());
    }, 70);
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

  const submittedByGroup = useMemo(() => {
    const map = new Map<string, TuttiFruttiSubmissionInfo>();
    for (const submission of submissions) {
      map.set(submission.groupId, submission);
    }
    return map;
  }, [submissions]);

  const roundRankings = useMemo(() => {
    const rows = groups.map((group) => {
      const submission = submittedByGroup.get(group.groupId);
      const total = submission
        ? Object.values(submission.answers).reduce(
            (sum, answer) => sum + answer.score,
            0
          )
        : 0;
      return {
        groupId: group.groupId,
        groupName: group.groupName,
        groupColor: group.groupColor,
        roundScore: total,
        matchScore: total,
      };
    });
    return calculateTuttiRanking(rows, 'round');
  }, [groups, submittedByGroup]);

  const matchRankings = useMemo(() => {
    if (!adminState || !match) return [];
    const totals = new Map<string, number>();
    for (const group of groups) totals.set(group.groupId, 0);
    for (const row of adminState.roundScores) {
      totals.set(row.groupId, (totals.get(row.groupId) ?? 0) + row.roundScore);
    }
    const rows = Array.from(totals.entries()).map(([groupId, total]) => {
      const group = groups.find((item) => item.groupId === groupId);
      return {
        groupId,
        groupName: group?.groupName ?? 'Grupo',
        groupColor: group?.groupColor ?? '#647475',
        roundScore: 0,
        matchScore: total,
      };
    });
    return calculateTuttiRanking(rows, 'match');
  }, [adminState, groups, match]);

  const matchRoundsCount = useMemo(() => {
    if (!adminState) return 0;
    return new Set(adminState.roundScores.map((row) => row.roundId)).size;
  }, [adminState]);

  const handleStopLetter = async () => {
    const letter = rouletteLetter;
    const result = await lockRound(letter);
    if (result.success) {
      showFeedback(
        'success',
        `Letra fijada: ${letter}. Secciones listas; pulsa Comenzar para iniciar la cuenta regresiva.`
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo fijar la letra.');
    }
  };

  const handleBeginRound = async () => {
    const result = await beginRound();
    if (result.success) {
      showFeedback(
        'success',
        'Cuenta regresiva iniciada: 3, 2, 1. Los campos se activarán al terminar.'
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo comenzar la ronda.');
    }
  };

  const handleSelectReviewGroup = async (groupId: string) => {
    if (!round) return;
    setSelectedReviewGroupId(groupId);
    if (round.review_group_id === groupId) return;
    const result = await setReviewGroup(groupId, round.id);
    if (!result.success) {
      setSelectedReviewGroupId(round.review_group_id ?? null);
      showFeedback(
        'error',
        result.error ??
          'No se pudo sincronizar el grupo con la pantalla /display.'
      );
    }
  };

  const handleNavigateReviewGroup = (delta: number) => {
    if (reviewSlides.length === 0) return;
    const currentIndex = selectedReviewIndex >= 0 ? selectedReviewIndex : 0;
    const nextIndex = getWrappedCarouselIndex(
      currentIndex,
      reviewSlides.length,
      delta
    );
    const nextSlide = reviewSlides[nextIndex];
    if (nextSlide) void handleSelectReviewGroup(nextSlide.groupId);
  };

  const handleStartRound = async () => {
    const result = await startRound();
    if (result.success) {
      showFeedback('success', 'Sorteo de letra iniciado. ¡Detenlo para fijarla!');
    } else {
      showFeedback('error', result.error ?? 'No se pudo iniciar la ronda.');
    }
  };

  const handleFinishPlayingRound = async () => {
    const result = await finishRound();
    if (result.success) {
      showFeedback(
        'success',
        'Ronda finalizada. Ya puedes revisar y puntuar las respuestas.'
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo finalizar la ronda.');
    }
  };

  const handleCancelLetterRound = async () => {
    const result = await finishRound();
    if (result.success) {
      showFeedback('success', 'Ronda cancelada. Puedes iniciar otra ronda.');
    } else {
      showFeedback('error', result.error ?? 'No se pudo cancelar la ronda.');
    }
  };

  const handlePublishRound = async () => {
    const result = await publishRound();
    if (result.success) {
      showFeedback('success', 'Resultados de la ronda publicados.');
    } else {
      showFeedback('error', result.error ?? 'No se pudieron publicar los resultados.');
    }
  };

  const handleScoreAnswer = async (
    answerId: string,
    score: TuttiFruttiScore
  ) => {
    const result = await scoreAnswer(answerId, score);
    if (!result.success) {
      showFeedback('error', result.error ?? 'No se pudo guardar la puntuación.');
    }
  };

  const handleAddSection = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = sectionName.trim();
    if (!name) {
      showFeedback('error', 'Escribe el nombre de la sección.');
      return;
    }
    const result = await createSection(name);
    if (result.success) {
      setSectionName('');
      showFeedback('success', `Sección "${name}" agregada.`);
    } else {
      showFeedback('error', result.error ?? 'No se pudo agregar la sección.');
    }
  };

  const handleSaveSectionName = async (sectionId: string) => {
    const name = editingName.trim();
    if (!name) {
      showFeedback('error', 'El nombre de la sección no puede estar vacío.');
      return;
    }
    const result = await updateSection(sectionId, { name });
    if (result.success) {
      setEditingSectionId(null);
      setEditingName('');
      showFeedback('success', 'Sección actualizada.');
    } else {
      showFeedback('error', result.error ?? 'No se pudo actualizar la sección.');
    }
  };

  const handleToggleSection = async (sectionId: string, isActive: boolean) => {
    const result = await updateSection(sectionId, { isActive });
    if (result.success) {
      showFeedback(
        'success',
        isActive ? 'Sección activada.' : 'Sección pausada.'
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo actualizar la sección.');
    }
  };

  const handleDeleteSection = async (sectionId: string, name: string) => {
    if (!window.confirm(`¿Eliminar la sección "${name}"?`)) return;
    const result = await deleteSection(sectionId);
    if (result.success) {
      showFeedback('success', `Sección "${name}" eliminada.`);
    } else {
      showFeedback('error', result.error ?? 'No se pudo eliminar la sección.');
    }
  };

  const handleCreateMatch = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = matchName.trim();
    if (!name) {
      showFeedback('error', 'Escribe un nombre para la partida.');
      return;
    }
    const result = await createMatch(name);
    if (result.success) {
      showFeedback('success', `Partida "${name}" creada.`);
    } else {
      showFeedback('error', result.error ?? 'No se pudo crear la partida.');
    }
  };

  const handleFinishMatch = async () => {
    const result = await finishMatch();
    setIsFinishMatchOpen(false);
    if (result.success) {
      showFeedback(
        'success',
        'Partida terminada. Copia el resumen al marcador general.'
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo terminar la partida.');
    }
  };

  const handleSetScene = async (scene: 'tutti_frutti' | 'scoreboard') => {
    const result = await setScene(scene);
    if (result.success) {
      showFeedback(
        'success',
        scene === 'tutti_frutti'
          ? 'Proyección cambiada a Tutti Frutti.'
          : 'Proyección de vuelta al marcador general.'
      );
    } else {
      showFeedback('error', result.error ?? 'No se pudo cambiar la proyección.');
    }
  };

  const handleCopySummary = async () => {
    if (!match) return;
    const text = formatTuttiSummaryClipboard(match.name, matchRankings);
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      showFeedback('error', 'No se pudo copiar el resumen al portapapeles.');
      return;
    }
    setCopiedSummary(true);
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedSummary(false);
    }, 2200);
  };

  if (!canOperate) {
    return (
      <div className="space-y-4">
        <Card className="border-terracota/50 bg-terracota/10">
          <h2 className="text-lg font-black text-ink">Acceso restringido</h2>
          <p className="mt-1 text-sm text-muted">
            Tu rol no tiene permiso para configurar u operar Tutti Frutti. Solo
            Admin, Helper y Superadmin pueden usar este módulo.
          </p>
        </Card>
      </div>
    );
  }

  if (isLoading && !adminState) {
    return (
      <div className="py-10">
        <LoadingScreen
          message="Cargando Tutti Frutti…"
          submessage="Sincronizando secciones, partida y rondas"
        />
      </div>
    );
  }

  const renderReviewSubmission = (submission: TuttiFruttiSubmissionInfo) => {
    const group = groups.find((item) => item.groupId === submission.groupId);
    const total = Object.values(submission.answers).reduce(
      (sum, answer) => sum + answer.score,
      0
    );
    return (
      <div
        key={submission.id}
        className="rounded-2xl border border-line bg-bg/50 p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black text-bg" style={{ backgroundColor: group?.groupColor ?? '#647475' }}>
              #{submission.finishOrder}
            </span>
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: group?.groupColor ?? '#647475' }}
            />
            <span className="truncate text-sm font-black text-ink">
              {group?.groupName ?? 'Grupo'}
            </span>
            <Badge variant="default">
              {formatTimestamp(submission.submittedAt)}
            </Badge>
          </div>
          <span className="font-mono text-sm font-black text-arena">
            {total} pts
          </span>
        </div>

        <div className="space-y-2.5">
          {roundSections.map((section) => {
            const answer = submission.answers[section.id];
            const text = answer?.answerText ?? '';
            const hasText = text.trim().length > 0;
            const mismatch =
              hasText &&
              Boolean(round?.letter) &&
              !matchesStartingLetter(text, round?.letter ?? '');
            const currentScore = answer?.score ?? 0;
            return (
              <div
                key={section.id}
                className="grid grid-cols-1 gap-2 rounded-xl border border-line/70 bg-surface/60 p-2.5 md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-muted" title={section.name}>
                    {section.displayOrder + 1}. {section.name}
                  </p>
                </div>
                <div className="min-w-0">
                  <p
                    className={`break-words text-sm font-semibold ${
                      hasText ? 'text-ink' : 'italic text-muted/70'
                    }`}
                  >
                    {hasText ? text : '(sin respuesta)'}
                  </p>
                  {mismatch && (
                    <p className="mt-0.5 text-[11px] font-semibold text-arena">
                      ⚠ La respuesta no inicia con la letra {round?.letter}. Es
                      solo una advertencia visual; puntúa según tu criterio.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 md:justify-end">
                  <button
                    type="button"
                    disabled={!answer}
                    onClick={() => {
                      if (answer) void handleScoreAnswer(answer.id, 0);
                    }}
                    className={scoreButtonClasses(currentScore === 0, 'neutral')}
                    title="0 puntos"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={!answer}
                    onClick={() => {
                      if (answer) void handleScoreAnswer(answer.id, 50);
                    }}
                    className={scoreButtonClasses(currentScore === 50, 'fifty')}
                    title="+50 puntos"
                  >
                    +50
                  </button>
                  <button
                    type="button"
                    disabled={!answer}
                    onClick={() => {
                      if (answer) void handleScoreAnswer(answer.id, 100);
                    }}
                    className={scoreButtonClasses(currentScore === 100, 'hundred')}
                    title="+100 puntos"
                  >
                    +100
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderRanking = (
    rows: ReturnType<typeof calculateTuttiRanking>,
    mode: 'round' | 'match'
  ) => (
    <ol className="divide-y divide-line/70">
      {rows.map((row) => (
        <li
          key={row.groupId}
          className="flex items-center justify-between gap-3 py-2.5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="w-7 shrink-0 font-mono text-sm font-bold text-muted">
              {row.rank}°
            </span>
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: row.groupColor }}
            />
            <span className="truncate text-sm font-bold text-ink">
              {row.groupName}
            </span>
            {row.isTied && <Badge variant="warning">Empate</Badge>}
          </div>
          <span className="shrink-0 font-mono text-sm font-black text-arena">
            {mode === 'round' ? row.roundScore : row.matchScore} pts
          </span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="border-b border-line pb-3">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge variant="warning">Tutti Frutti / ¡Basta!</Badge>
          <Badge variant="info">Un dispositivo por grupo</Badge>
          <Badge variant="success">Revisión manual 0 / +50 / +100</Badge>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
              Tutti Frutti
            </h2>
            <p className="max-w-3xl text-xs text-muted sm:text-sm">
              Configura las secciones, sortea la letra, controla el contador de
              120 s y revisa las respuestas. Los puntos se muestran en un
              resumen manual para copiar al marcador general; no se registran en
              los movimientos de puntuación.
            </p>
          </div>
          <Link
            to="/admin/tutti-frutti/qr"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-arena/50 bg-arena/10 px-4 text-sm font-bold text-arena hover:bg-arena/20"
          >
            📱 QR por grupo
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${feedbackClasses(
            feedback.type
          )}`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100"
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-terracota/60 bg-terracota/10 px-4 py-3 text-sm text-terracota"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            Reintentar
          </Button>
        </div>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-ink">Proyección /display</h3>
          <p className="text-xs text-muted">
            Cambia la pantalla pública a la escena de Tutti Frutti o vuelve al
            marcador general.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={isActing}
            onClick={() => void handleSetScene('tutti_frutti')}
          >
            Proyectar Tutti Frutti
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={isActing}
            onClick={() => void handleSetScene('scoreboard')}
          >
            Volver al marcador
          </Button>
          <Link
            to="/display"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-line"
          >
            Abrir /display ↗
          </Link>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-ink">
                Secciones configurables
              </h3>
              <p className="text-xs text-muted">
                Cada ronda elige 7 secciones activas al azar.
              </p>
            </div>
            <Badge variant={activeSectionsCount >= SECTION_MIN_ACTIVE ? 'success' : 'danger'}>
              {activeSectionsCount} activas / {sections.length}
            </Badge>
          </div>

          {activeSectionsCount < SECTION_MIN_ACTIVE && (
            <p className="rounded-xl border border-arena/40 bg-arena/10 px-3 py-2 text-xs font-semibold text-arena">
              Necesitas al menos {SECTION_MIN_ACTIVE} secciones activas para
              iniciar una ronda.
            </p>
          )}

          <form onSubmit={(event) => void handleAddSection(event)} className="flex gap-2">
            <input
              type="text"
              value={sectionName}
              onChange={(event) => setSectionName(event.target.value)}
              placeholder="Nueva sección (ej. Animales)"
              maxLength={100}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-arena/60"
            />
            <Button type="submit" variant="primary" size="sm" disabled={isActing}>
              Agregar
            </Button>
          </form>

          {sections.length === 0 ? (
            <EmptyState
              icon="📋"
              title="Sin secciones"
              description="Agrega las categorías que usarás en las rondas de Tutti Frutti."
            />
          ) : (
            <ul className="max-h-[26rem] space-y-1.5 overflow-y-auto pr-1">
              {sections.map((section, index) => {
                const isEditing = editingSectionId === section.id;
                return (
                  <li
                    key={section.id}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2 ${
                      section.is_active
                        ? 'border-line bg-bg/60'
                        : 'border-line/60 bg-bg/25 opacity-75'
                    }`}
                  >
                    <span className="w-6 shrink-0 text-center font-mono text-xs font-bold text-muted">
                      {index + 1}
                    </span>
                    {isEditing ? (
                      <>
                        <input
                          type="text"
                          value={editingName}
                          onChange={(event) => setEditingName(event.target.value)}
                          maxLength={100}
                          className="min-h-10 min-w-0 flex-1 rounded-lg border border-arena/60 bg-bg px-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-arena/60"
                          autoFocus
                        />
                        <div className="flex gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isActing}
                            onClick={() => void handleSaveSectionName(section.id)}
                          >
                            Guardar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingSectionId(null);
                              setEditingName('');
                            }}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink" title={section.name}>
                          {section.name}
                        </span>
                        {!section.is_active && <Badge variant="default">Pausada</Badge>}
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSectionId(section.id);
                              setEditingName(section.name);
                            }}
                            className="min-h-10 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink hover:bg-line"
                            title="Editar nombre"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            disabled={isActing}
                            onClick={() =>
                              void handleToggleSection(section.id, !section.is_active)
                            }
                            className="min-h-10 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink hover:bg-line disabled:opacity-50"
                            title={section.is_active ? 'Pausar sección' : 'Activar sección'}
                          >
                            {section.is_active ? 'Pausar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            disabled={isActing}
                            onClick={() => void handleDeleteSection(section.id, section.name)}
                            className="min-h-10 rounded-lg border border-terracota/40 bg-terracota/10 px-2.5 text-xs font-bold text-terracota hover:bg-terracota/20 disabled:opacity-50"
                            title="Eliminar sección"
                          >
                            ✕
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-ink">Partida</h3>
                <p className="text-xs text-muted">
                  Se congela la lista de grupos activos (máximo 10).
                </p>
              </div>
              {match && (
                <Badge variant={isMatchActive ? 'success' : 'default'}>
                  {isMatchActive ? 'Partida activa' : 'Partida finalizada'}
                </Badge>
              )}
            </div>

            {isMatchActive && match ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-salvia/40 bg-salvia/10 p-3">
                  <p className="text-base font-black text-ink">{match.name}</p>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted">
                    <span>{groups.length} grupos</span>
                    <span>·</span>
                    <span>{matchRoundsCount} rondas con revisión</span>
                    <span>·</span>
                    <span>Creada {formatDateTime(match.created_at)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isActing}
                    onClick={() => setIsFinishMatchOpen(true)}
                  >
                    Terminar partida
                  </Button>
                  <Link
                    to="/admin/tutti-frutti/qr"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-line"
                  >
                    Ver QR de los grupos
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(event) => void handleCreateMatch(event)}
                className="space-y-2"
              >
                {match && match.status === 'finished' && (
                  <p className="rounded-xl border border-line bg-bg/60 px-3 py-2 text-xs text-muted">
                    La partida <strong className="text-ink">{match.name}</strong>{' '}
                    terminó {match.finished_at ? formatDateTime(match.finished_at) : ''}.
                    Puedes revisar el resumen de abajo o crear una nueva partida.
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={matchName}
                    onChange={(event) => setMatchName(event.target.value)}
                    maxLength={100}
                    placeholder="Nombre de la partida"
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-arena/60"
                  />
                  <Button type="submit" variant="primary" size="sm" disabled={isActing}>
                    Crear partida
                  </Button>
                </div>
                {activeSectionsCount < SECTION_MIN_ACTIVE && (
                  <p className="text-xs font-semibold text-arena">
                    Recuerda: necesitas al menos 7 secciones activas para iniciar
                    la primera ronda.
                  </p>
                )}
              </form>
            )}
          </Card>

          {isMatchActive && (
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-ink">Ronda actual</h3>
                  <p className="text-xs text-muted">
                    {round
                      ? `Ronda #${round.round_number} · letra ${round.letter}`
                      : 'Aún no se ha iniciado ninguna ronda.'}
                  </p>
                </div>
                {round && (
                  <Badge
                    variant={
                      round.status === 'playing' || round.status === 'reveal'
                        ? 'warning'
                        : round.status === 'review'
                          ? 'info'
                          : round.status === 'results'
                            ? 'success'
                            : 'default'
                    }
                  >
                    {round.status === 'letter'
                      ? 'Sorteo de letra'
                      : round.status === 'reveal'
                        ? 'Secciones a completar'
                        : round.status === 'playing'
                          ? countdown.isCountingDown
                            ? `Cuenta regresiva ${countdown.seconds}…`
                            : `En juego ${timer.formattedTime}`
                          : round.status === 'review'
                            ? 'En revisión'
                            : round.status === 'results'
                              ? 'Resultados publicados'
                              : 'Ronda cerrada'}
                  </Badge>
                )}
              </div>

              {!round && (
                <EmptyState
                  icon="🎲"
                  title="Listo para la primera ronda"
                  description="Inicia una ronda para sortear la letra. Al fijarla se mostrarán las 7 secciones a completar y podrás pulsar Comenzar para la cuenta regresiva 3, 2, 1 y el contador de 120 segundos."
                  actionLabel={isActing ? undefined : 'Iniciar ronda'}
                  onAction={() => void handleStartRound()}
                />
              )}

              {round && round.status === 'letter' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-arena/50 bg-bg/80 p-4 text-center">
                    <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted">
                      Sorteando letra
                    </p>
                    <div className="my-3 flex h-36 items-center justify-center sm:h-44">
                      <AnimatePresence mode="popLayout">
                        <motion.span
                          key={`${rouletteLetter}-${nowMs}`}
                          initial={{ opacity: 0.4, scale: 0.82, rotateX: 30 }}
                          animate={{ opacity: 1, scale: 1, rotateX: 0 }}
                          exit={{ opacity: 0, scale: 1.15 }}
                          transition={{ duration: 0.12 }}
                          className="font-black leading-none text-arena text-[clamp(5rem,16vw,10rem)]"
                        >
                          {rouletteLetter}
                        </motion.span>
                      </AnimatePresence>
                    </div>
                    <p className="text-xs text-muted">
                      Pulsa el botón cuando quieras fijar la letra mostrada.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={isActing || activeSectionsCount < SECTION_MIN_ACTIVE}
                      onClick={() => void handleStopLetter()}
                    >
                      ¡Detener letra!
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={isActing}
                      onClick={() => void handleCancelLetterRound()}
                    >
                      Cancelar ronda
                    </Button>
                  </div>
                  {activeSectionsCount < SECTION_MIN_ACTIVE && (
                    <p className="text-xs font-semibold text-terracota">
                      Activa al menos 7 secciones para poder fijar la letra.
                    </p>
                  )}
                </div>
              )}

              {round && round.status === 'reveal' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-arena/50 bg-bg/80 p-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <motion.div
                        key={`${round.id}-${round.letter}`}
                        initial={{ scale: 0.75, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{
                          type: 'spring',
                          stiffness: 220,
                          damping: 18,
                        }}
                        className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-2 border-arena/60 bg-arena/10"
                      >
                        <span className="font-black leading-none text-arena text-[clamp(4rem,10vw,6rem)]">
                          {round.letter}
                        </span>
                      </motion.div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-muted">
                          Letra fijada · Ronda #{round.round_number}
                        </p>
                        <p className="text-base font-black text-ink">
                          Secciones a completar
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          Los campos de los grupos permanecen bloqueados. Pulsa
                          Comenzar para iniciar la cuenta regresiva 3, 2, 1; al
                          terminar se activarán los campos y el contador de 120
                          s.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-bold text-muted">
                      7 secciones sorteadas para esta ronda
                    </p>
                    <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {roundSections.map((section, index) => (
                        <motion.li
                          key={section.id}
                          initial={{ opacity: 0, x: -16, scale: 0.95 }}
                          animate={{ opacity: 1, x: 0, scale: 1 }}
                          transition={{
                            delay: index * 0.16,
                            type: 'spring',
                            stiffness: 240,
                            damping: 20,
                          }}
                          className="flex items-center gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-sm font-semibold text-ink"
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-arena/15 font-mono text-[11px] font-black text-arena">
                            {index + 1}
                          </span>
                          <span className="truncate">{section.name}</span>
                        </motion.li>
                      ))}
                    </ol>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={isActing}
                      onClick={() => void handleBeginRound()}
                    >
                      Comenzar (3, 2, 1)
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={isActing}
                      onClick={() => void handleCancelLetterRound()}
                    >
                      Cancelar ronda
                    </Button>
                  </div>
                </div>
              )}

              {round && round.status === 'playing' && (
                <div className="space-y-4">
                  {countdown.isCountingDown && (
                    <div className="rounded-2xl border border-arena/60 bg-arena/10 px-4 py-4 text-center">
                      <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-muted">
                        Cuenta regresiva · campos bloqueados
                      </p>
                      <AnimatePresence mode="popLayout">
                        <motion.span
                          key={countdown.seconds}
                          initial={{ opacity: 0, scale: 0.5 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 1.35 }}
                          transition={{ duration: 0.2 }}
                          className="my-1 block font-black leading-none text-arena text-6xl sm:text-7xl"
                        >
                          {countdown.seconds}
                        </motion.span>
                      </AnimatePresence>
                      <p className="text-xs font-semibold text-muted">
                        Los grupos podrán escribir y enviar recién cuando la
                        cuenta llegue a 0.
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-arena/50 bg-bg/80 px-5 py-3">
                      <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-muted">
                        Letra
                      </span>
                      <span className="font-black leading-none text-arena text-[clamp(3.5rem,10vw,6.5rem)]">
                        {round.letter}
                      </span>
                    </div>
                    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-bg/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-muted">
                            Tiempo restante
                          </p>
                          <p
                            className={`font-mono text-[clamp(2rem,6vw,3rem)] font-black leading-none tabular-nums ${
                              timer.isExpired ? 'text-terracota' : 'text-ink'
                            }`}
                          >
                            {timer.formattedTime}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-bold uppercase tracking-widest text-muted">
                            Velocidad
                          </p>
                          <Badge variant={timer.multiplier > 1 ? 'warning' : 'default'}>
                            x{timer.multiplier}
                          </Badge>
                          <p className="mt-1 text-[11px] text-muted">
                            {round.finish_count} envío(s) · cada envío duplica
                            la velocidad del temporizador
                          </p>
                        </div>
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-muted">
                          <span>Grupos que ya enviaron</span>
                          <span>
                            {submissions.length} / {groups.length}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {groups.map((group) => {
                            const sent = submittedByGroup.get(group.groupId);
                            return (
                              <span
                                key={group.groupId}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                                  sent
                                    ? 'border-salvia/50 bg-salvia/15 text-ink'
                                    : 'border-line bg-surface-2 text-muted'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: group.groupColor }}
                                />
                                {group.groupName}
                                {sent ? ` ✓ #${sent.finishOrder}` : ' …'}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-bold text-muted">
                      7 secciones sorteadas para esta ronda
                    </p>
                    <ol className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {roundSections.map((section, index) => (
                        <li
                          key={section.id}
                          className="flex items-center gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-sm font-semibold text-ink"
                        >
                          <span className="text-xs font-black text-muted">
                            {index + 1}.
                          </span>
                          <span className="truncate">{section.name}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {timer.isExpired && (
                    <p className="rounded-xl border border-terracota/50 bg-terracota/10 px-3 py-2 text-xs font-bold text-terracota">
                      ⏱ El tiempo de la ronda terminó. Los grupos ya no pueden
                      enviar; finaliza la ronda para pasar a revisión.
                    </p>
                  )}

                  <Button
                    variant="primary"
                    size="lg"
                    disabled={isActing || countdown.isCountingDown}
                    onClick={() => void handleFinishPlayingRound()}
                  >
                    {countdown.isCountingDown
                      ? 'Esperando inicio de la ronda…'
                      : 'Finalizar ronda y revisar respuestas'}
                  </Button>
                </div>
              )}

              {round && round.status === 'review' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-azulgris/40 bg-azulgris/10 p-3 text-xs text-muted">
                    <p className="font-bold text-ink">
                      Revisión manual · letra {round.letter}
                    </p>
                    <p className="mt-0.5">
                      Recorre uno por uno todos los grupos de la partida y
                      puntúa cada respuesta con 0, +50 o +100. No hay validación
                      automática; la advertencia por letra inicial es solo
                      visual. La pantalla <span className="font-mono font-bold text-ink">/display</span>{' '}
                      mostrará el mismo grupo y sus respuestas que selecciones
                      aquí.
                    </p>
                  </div>

                  {reviewSlides.length === 0 ? (
                    <EmptyState
                      icon="📭"
                      title="Sin grupos en esta partida"
                      description="No hay grupos congelados para revisar en esta ronda."
                    />
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-muted">
                            Equipos ({reviewSlides.length}) · selecciona un
                            grupo para revisar sus 7 respuestas
                          </p>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={reviewSlides.length <= 1}
                              onClick={() => handleNavigateReviewGroup(-1)}
                            >
                              ← Anterior
                            </Button>
                            <span className="min-w-14 text-center text-xs font-bold text-muted">
                              {selectedReviewIndex + 1} / {reviewSlides.length}
                            </span>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={reviewSlides.length <= 1}
                              onClick={() => handleNavigateReviewGroup(1)}
                            >
                              Siguiente →
                            </Button>
                          </div>
                        </div>

                        <div
                          role="tablist"
                          aria-label="Grupos de la ronda"
                          className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3"
                        >
                          {reviewSlides.map((slide) => {
                            const active =
                              slide.groupId === selectedReviewSlide?.groupId;
                            return (
                              <button
                                key={slide.groupId}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() =>
                                  void handleSelectReviewGroup(slide.groupId)
                                }
                                className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                                  active
                                    ? 'border-arena bg-arena/15 text-ink ring-2 ring-arena/40'
                                    : slide.hasSubmission
                                      ? 'border-line bg-bg/50 text-ink hover:border-arena/50'
                                      : 'border-line/60 bg-bg/30 text-muted hover:border-arena/40'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor: slide.groupColor,
                                    }}
                                  />
                                  <span className="truncate">
                                    {slide.groupName}
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono text-[11px] font-black">
                                  {slide.hasSubmission
                                    ? `✓ #${slide.finishOrder} · ${slide.totalScore} pts`
                                    : 'Sin envío'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedReviewSlide?.hasSubmission ? (
                        (() => {
                          const submission = submissions.find(
                            (item) =>
                              item.groupId === selectedReviewSlide.groupId
                          );
                          return submission
                            ? renderReviewSubmission(submission)
                            : null;
                        })()
                      ) : (
                        <EmptyState
                          icon="📭"
                          title={`${selectedReviewSlide?.groupName ?? 'Este grupo'} no envió respuestas`}
                          description="Este grupo no tiene envío en la ronda. Puedes revisar otro equipo o publicar los resultados con 0 puntos para este grupo."
                        />
                      )}
                    </>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      disabled={isActing}
                      onClick={() => void handlePublishRound()}
                    >
                      Publicar resultados de la ronda
                    </Button>
                  </div>
                </div>
              )}

              {round && round.status === 'results' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-salvia/40 bg-salvia/10 p-3">
                    <p className="text-sm font-black text-ink">
                      Resultados de la ronda #{round.round_number} · letra{' '}
                      {round.letter}
                    </p>
                    <p className="text-xs text-muted">
                      Puntuación de esta ronda por grupo.
                    </p>
                  </div>
                  {renderRanking(roundRankings, 'round')}
                  <Button
                    variant="primary"
                    disabled={isActing || activeSectionsCount < SECTION_MIN_ACTIVE}
                    onClick={() => void handleStartRound()}
                  >
                    Iniciar nueva ronda
                  </Button>
                </div>
              )}

              {round && round.status === 'closed' && (
                <div className="space-y-3">
                  <p className="rounded-xl border border-line bg-bg/60 px-3 py-2 text-xs text-muted">
                    La ronda #{round.round_number} fue cancelada sin resultados.
                  </p>
                  <Button
                    variant="primary"
                    disabled={isActing || activeSectionsCount < SECTION_MIN_ACTIVE}
                    onClick={() => void handleStartRound()}
                  >
                    Iniciar nueva ronda
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {match && matchRankings.length > 0 && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-black text-ink">
                  {match.status === 'finished'
                    ? 'Resumen final de la partida'
                    : 'Resumen acumulado de la partida'}
                </h3>
                <Badge variant="warning">Copia manual</Badge>
              </div>
              <p className="mt-0.5 max-w-3xl text-xs text-muted">
                {match.name} · Los puntos de Tutti Frutti no se escriben en el
                historial de movimientos. Copia este resumen y regístralos
                manualmente en el marcador general si lo deseas.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleCopySummary()}
            >
              {copiedSummary ? 'Resumen copiado ✓' : 'Copiar resumen'}
            </Button>
          </div>
          {renderRanking(matchRankings, 'match')}
        </Card>
      )}

      <Modal
        isOpen={isFinishMatchOpen}
        onClose={() => {
          if (!isActing) setIsFinishMatchOpen(false);
        }}
        title="¿Terminar la partida?"
        description="Se cerrarán las rondas pendientes y la partida quedará finalizada."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={isActing}
              onClick={() => setIsFinishMatchOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={isActing}
              onClick={() => void handleFinishMatch()}
            >
              Sí, terminar partida
            </Button>
          </>
        }
      >
        <p>
          Después de terminar la partida podrás copiar el resumen final de
          puntos por grupo. Los puntos no se registran automáticamente en el
          marcador general.
        </p>
      </Modal>
    </div>
  );
};
