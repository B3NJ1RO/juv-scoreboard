import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Badge, Button, Card, LoadingScreen } from '@/components/common';
import {
  resolveTuttiCountdown,
  resolveTuttiTimer,
} from '@/domain/tuttiFrutti';
import { useTuttiFruttiPlayer } from '@/hooks';
import { formatTimestamp } from '@/utils';

export const TuttiFruttiPlayPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const {
    isValid,
    invalidReason,
    error,
    isLoading,
    isSubmitting,
    playerState,
    clockOffsetMs,
    refresh,
    submitAnswers,
  } = useTuttiFruttiPlayer(token);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, []);

  const round = playerState?.round ?? null;
  const roundId = round?.id ?? null;

  useEffect(() => {
    setAnswers({});
    setSubmitError(null);
  }, [roundId]);

  const sections = useMemo(
    () =>
      [...(playerState?.sections ?? [])].sort(
        (a, b) => a.displayOrder - b.displayOrder
      ),
    [playerState?.sections]
  );

  const timer = useMemo(
    () =>
      resolveTuttiTimer(
        round?.endsAt ?? null,
        round?.finishCount ?? 0,
        clockOffsetMs,
        nowMs,
        round?.durationSeconds ?? 120
      ),
    [
      clockOffsetMs,
      nowMs,
      round?.durationSeconds,
      round?.endsAt,
      round?.finishCount,
    ]
  );

  const countdown = useMemo(
    () =>
      resolveTuttiCountdown(
        round?.startsAt ?? null,
        clockOffsetMs,
        nowMs
      ),
    [clockOffsetMs, nowMs, round?.startsAt]
  );

  const group = playerState?.group ?? null;
  const match = playerState?.match ?? null;
  const mySubmission = playerState?.mySubmission ?? null;
  const roundStatus = round?.status ?? null;

  const canSubmit =
    isValid &&
    roundStatus === 'playing' &&
    countdown.isReady &&
    !timer.isExpired &&
    !mySubmission &&
    !isSubmitting;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!round || !canSubmit) return;
    setSubmitError(null);
    const payload = sections.map((section) => ({
      roundSectionId: section.id,
      text: answers[section.id] ?? '',
    }));
    const result = await submitAnswers(payload);
    if (!result.success) {
      setSubmitError(
        result.error ?? 'No se pudieron enviar las respuestas. Intenta de nuevo.'
      );
    }
  };

  const renderAnswerList = (showScores: boolean) => {
    if (!mySubmission) return null;
    return (
      <ul className="space-y-2">
        {sections.map((section) => {
          const answer = mySubmission.answers[section.id];
          const text = answer?.answerText ?? '';
          const score = answer?.score ?? 0;
          return (
            <li
              key={section.id}
              className="rounded-xl border border-line bg-bg/50 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-muted">{section.name}</p>
                {showScores && (
                  <Badge
                    variant={
                      score === 100 ? 'success' : score === 50 ? 'warning' : 'default'
                    }
                  >
                    +{score}
                  </Badge>
                )}
              </div>
              <p
                className={`mt-1 break-words text-sm font-semibold ${
                  text.trim().length > 0
                    ? 'text-ink'
                    : 'italic text-muted/70'
                }`}
              >
                {text.trim().length > 0 ? text : '(sin respuesta)'}
              </p>
            </li>
          );
        })}
      </ul>
    );
  };

  if (!isValid && !isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-4 text-ink">
        <Card className="w-full max-w-md space-y-3 border-terracota/50 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-terracota/50 bg-terracota/10 text-2xl">
            🔒
          </div>
          <h1 className="text-xl font-black text-ink">Enlace no disponible</h1>
          <p className="text-sm text-muted">
            {invalidReason ??
              'Este enlace no es válido o el grupo ya está vinculado a otro dispositivo.'}
          </p>
          <p className="text-xs text-muted/80">
            Cada grupo tiene un único dispositivo autorizado para responder.
          </p>
        </Card>
      </div>
    );
  }

  if (isLoading && !playerState) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
        <LoadingScreen
          message="Conectando con Tutti Frutti…"
          submessage="Validando el enlace del grupo"
        />
      </div>
    );
  }

  if (!playerState) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-4 text-ink">
        <Card className="w-full max-w-md space-y-3 text-center">
          <h1 className="text-xl font-black text-ink">Sin conexión</h1>
          <p className="text-sm text-muted">
            {error ?? 'No se pudo cargar el estado de la partida.'}
          </p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reintentar
          </Button>
        </Card>
      </div>
    );
  }

  const showScores = roundStatus === 'review' || roundStatus === 'results';

  return (
    <div className="min-h-dvh bg-bg px-3 py-4 text-ink sm:px-5 sm:py-6">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 px-4 py-3 shadow-lg">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-black text-bg shadow-md"
              style={{ backgroundColor: group?.color ?? '#647475' }}
            >
              🎉
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-arena">
                Tutti Frutti
              </p>
              <h1 className="truncate text-lg font-black leading-tight text-ink">
                {group?.name ?? 'Tu grupo'}
              </h1>
              <p className="truncate text-[11px] text-muted">
                {match ? match.name : 'Esperando partida activa'}
              </p>
            </div>
          </div>
          <Badge variant="success">Dispositivo vinculado</Badge>
        </header>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-terracota/50 bg-terracota/10 px-3 py-2 text-xs font-semibold text-terracota"
          >
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => void refresh()}>
              Reintentar
            </Button>
          </div>
        )}

        {!match && (
          <Card className="space-y-2 py-8 text-center">
            <div className="text-4xl">⏳</div>
            <h2 className="text-lg font-black text-ink">
              Esperando el inicio de la partida
            </h2>
            <p className="text-sm text-muted">
              El operador aún no ha creado una partida activa. Mantén esta
              página abierta; se actualizará automáticamente.
            </p>
          </Card>
        )}

        {match && !round && (
          <Card className="space-y-2 py-8 text-center">
            <div className="text-4xl">🎲</div>
            <h2 className="text-lg font-black text-ink">
              Listos para la primera ronda
            </h2>
            <p className="text-sm text-muted">
              Espera a que el operador inicie el sorteo de la letra.
            </p>
          </Card>
        )}

        {round && roundStatus === 'letter' && (
          <Card className="space-y-3 py-8 text-center">
            <motion.div
              animate={{ rotate: [0, 8, -8, 0] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="text-5xl"
            >
              🎲
            </motion.div>
            <h2 className="text-lg font-black text-ink">
              Sorteando la letra…
            </h2>
            <p className="text-sm text-muted">
              El operador detendrá la ruleta en un momento. Prepárate para
              responder en las 7 secciones.
            </p>
          </Card>
        )}

        {round &&
          (roundStatus === 'reveal' || roundStatus === 'playing') && (
          <div className="space-y-4">
            {roundStatus === 'reveal' && (
              <Card className="space-y-4 border-arena/50 bg-arena/5">
                <div className="flex items-center gap-3">
                  <motion.div
                    key={`${round.id}-${round.letter}`}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 220,
                      damping: 18,
                    }}
                    className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-arena/60 bg-arena/10 sm:h-24 sm:w-24"
                  >
                    <span className="text-5xl font-black leading-none text-arena sm:text-6xl">
                      {round.letter}
                    </span>
                  </motion.div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">
                      Ronda #{round.roundNumber} · letra fijada
                    </p>
                    <h2 className="text-lg font-black leading-tight text-ink">
                      Secciones a completar
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      El operador pulsará Comenzar. Después habrá una cuenta
                      regresiva 3, 2, 1 y recién se activarán los campos.
                    </p>
                  </div>
                </div>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {sections.map((section, index) => (
                    <motion.li
                      key={section.id}
                      initial={{ opacity: 0, x: -14, scale: 0.96 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      transition={{
                        delay: index * 0.16,
                        type: 'spring',
                        stiffness: 240,
                        damping: 20,
                      }}
                      className="flex items-center gap-2 rounded-xl border border-line bg-surface/80 px-3 py-2"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-arena/15 font-mono text-[11px] font-black text-arena">
                        {index + 1}
                      </span>
                      <span className="min-w-0 text-sm font-bold text-ink">
                        {section.name}
                      </span>
                    </motion.li>
                  ))}
                </ul>
                <p className="rounded-xl border border-line bg-bg/60 px-3 py-2 text-center text-xs font-semibold text-muted">
                  🔒 Campos bloqueados hasta que termine la cuenta regresiva
                </p>
              </Card>
            )}

            {roundStatus === 'playing' && countdown.isCountingDown && (
              <Card className="space-y-2 border-arena/60 bg-arena/10 py-5 text-center">
                <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-muted">
                  La ronda comienza en
                </p>
                <AnimatePresence mode="popLayout">
                  <motion.span
                    key={countdown.seconds}
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.4 }}
                    transition={{ duration: 0.2 }}
                    className="block font-black leading-none text-arena text-7xl sm:text-8xl"
                  >
                    {countdown.seconds}
                  </motion.span>
                </AnimatePresence>
                <p className="text-xs font-semibold text-muted">
                  Los campos permanecen bloqueados hasta que la cuenta llegue a
                  0.
                </p>
              </Card>
            )}

            {roundStatus === 'playing' && (
              <Card className="space-y-3">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                  <motion.div
                    key={`${round.id}-${round.letter}`}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 220,
                      damping: 18,
                    }}
                    className="flex h-24 w-24 items-center justify-center rounded-2xl border border-arena/60 bg-arena/10 sm:h-28 sm:w-28"
                  >
                    <span className="text-6xl font-black leading-none text-arena sm:text-7xl">
                      {round.letter}
                    </span>
                  </motion.div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">
                      Ronda #{round.roundNumber} · tiempo restante
                    </p>
                    <p
                      className={`font-mono text-4xl font-black leading-none tabular-nums sm:text-5xl ${
                        timer.isExpired ? 'text-terracota' : 'text-ink'
                      }`}
                    >
                      {timer.formattedTime}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={timer.multiplier > 1 ? 'warning' : 'default'}
                      >
                        Velocidad x{timer.multiplier}
                      </Badge>
                      <span className="text-[11px] text-muted">
                        {round.finishCount} envío(s); cada envío duplica la
                        velocidad del temporizador
                      </span>
                    </div>
                  </div>
                </div>
                {timer.isExpired && (
                  <p className="rounded-xl border border-terracota/50 bg-terracota/10 px-3 py-2 text-xs font-bold text-terracota">
                    ⏱ El tiempo terminó. Ya no se pueden enviar respuestas en
                    esta ronda.
                  </p>
                )}
              </Card>
            )}

            {mySubmission ? (
              <Card className="space-y-3 border-salvia/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black text-ink">
                      ¡Respuestas enviadas!
                    </h2>
                    <p className="text-xs text-muted">
                      Envío #{mySubmission.finishOrder} ·{' '}
                      {formatTimestamp(mySubmission.submittedAt)}. Solo hay un
                      envío por grupo.
                    </p>
                  </div>
                  <Badge variant="success">Recibido ✓</Badge>
                </div>
                {renderAnswerList(false)}
                <p className="text-xs text-muted">
                  Espera a que el operador finalice la ronda y revise las
                  respuestas.
                </p>
              </Card>
            ) : (
              <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
                <Card className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-black text-ink">
                        {roundStatus === 'reveal'
                          ? `Secciones para la letra ${round.letter}`
                          : `Tus respuestas para la letra ${round.letter}`}
                      </h2>
                      <p className="text-xs text-muted">
                        {roundStatus === 'reveal'
                          ? 'Los campos están bloqueados. Espera a que el operador pulse Comenzar y termine la cuenta regresiva 3, 2, 1.'
                          : 'Completa las 7 secciones. Puedes dejar en blanco las que no sepas; solo puedes enviar una vez.'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {sections.map((section, index) => {
                      const value = answers[section.id] ?? '';
                      return (
                        <label
                          key={section.id}
                          className="block rounded-xl border border-line bg-bg/50 p-3"
                        >
                          <span className="mb-1.5 flex items-center gap-2 text-xs font-bold text-ink">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-2 font-mono text-[11px] text-arena">
                              {index + 1}
                            </span>
                            {section.name}
                          </span>
                          <input
                            type="text"
                            value={value}
                            onChange={(event) =>
                              setAnswers((previous) => ({
                                ...previous,
                                [section.id]: event.target.value.slice(0, 200),
                              }))
                            }
                            maxLength={200}
                            disabled={!canSubmit}
                            placeholder={`Respuesta para ${section.name}…`}
                            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-60"
                          />
                        </label>
                      );
                    })}
                  </div>

                  {submitError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-terracota/50 bg-terracota/10 px-3 py-2 text-xs font-semibold text-terracota"
                    >
                      {submitError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={!canSubmit}
                    className="w-full"
                  >
                    {isSubmitting
                      ? 'Enviando respuestas…'
                      : roundStatus === 'reveal'
                        ? 'Esperando que el operador inicie'
                        : countdown.isCountingDown
                          ? `Comienza en ${countdown.seconds}…`
                          : timer.isExpired
                            ? 'Tiempo agotado'
                            : 'Enviar respuestas'}
                  </Button>
                  <p className="text-center text-[11px] text-muted">
                    Al enviar, el tiempo restante de toda la ronda se divide
                    entre 2.
                  </p>
                </Card>
              </form>
            )}
          </div>
        )}

        {round && (roundStatus === 'review' || roundStatus === 'results') && (
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-black text-ink">
                  {roundStatus === 'review'
                    ? 'Ronda en revisión'
                    : `Resultados de la ronda #${round.roundNumber}`}
                </h2>
                <p className="text-xs text-muted">
                  Letra {round.letter} ·{' '}
                  {mySubmission
                    ? mySubmission.totalScore > 0 || roundStatus === 'results'
                      ? `Puntuación: ${mySubmission.totalScore} pts`
                      : 'El operador está puntuando las respuestas'
                    : 'No alcanzaste a enviar respuestas en esta ronda'}
                </p>
              </div>
              <Badge variant={roundStatus === 'review' ? 'info' : 'success'}>
                {roundStatus === 'review' ? 'Revisión manual' : 'Publicada'}
              </Badge>
            </div>

            {mySubmission ? (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs font-semibold text-muted">
                  <span>Envío #{mySubmission.finishOrder}</span>
                  <span>·</span>
                  <span>{formatTimestamp(mySubmission.submittedAt)}</span>
                  <span>·</span>
                  <span className="text-arena">
                    {mySubmission.totalScore} pts
                  </span>
                </div>
                {renderAnswerList(showScores)}
                {roundStatus === 'review' && (
                  <p className="text-xs text-muted">
                    El operador está revisando las respuestas con 0, +50 o +100
                    puntos por sección. La puntuación se actualiza en vivo.
                  </p>
                )}
              </>
            ) : (
              <p className="rounded-xl border border-line bg-bg/50 px-3 py-3 text-sm text-muted">
                La ronda terminó antes de que este grupo enviara respuestas.
                Espera la siguiente ronda.
              </p>
            )}
          </Card>
        )}

        {round && roundStatus === 'closed' && (
          <Card className="space-y-2 py-6 text-center">
            <h2 className="text-lg font-black text-ink">Ronda cancelada</h2>
            <p className="text-sm text-muted">
              Esta ronda fue cerrada sin resultados. Espera a que el operador
              inicie la siguiente.
            </p>
          </Card>
        )}

        <p className="pb-4 text-center text-[11px] text-muted/70">
          Scoreboard Juvenil · Tutti Frutti
        </p>
      </div>
    </div>
  );
};
