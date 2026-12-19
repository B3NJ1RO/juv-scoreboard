import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { DisplayTimerSnapshot } from '@/domain/display';
import { useAuth, useDisplayControl } from '@/hooks';
import { Badge, Button, Card } from '@/components/common';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

function timerStatusLabel(snapshot: DisplayTimerSnapshot): string {
  switch (snapshot.status) {
    case 'running':
      return 'En marcha';
    case 'paused':
      return 'Pausado';
    case 'expired':
      return 'Tiempo agotado';
    default:
      return 'Detenido';
  }
}

export const AdminControlPage: React.FC = () => {
  const { role, permissions, isConfigured } = useAuth();
  const {
    competition,
    displayState,
    latestPublicationNumber,
    hasCeremonyPublication,
    timerSnapshot,
    timerText,
    timerVisible,
    isLoading,
    isActing,
    error,
    refresh,
    setScene,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    addThirtySeconds,
  } = useDisplayControl();

  const [minutes, setMinutes] = useState('0');
  const [seconds, setSeconds] = useState('30');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [addFlash, setAddFlash] = useState(0);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = (next: Feedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 4200);
  };

  const canControl =
    permissions.canManageCompetitions &&
    (role === 'Admin' || role === 'Superadmin');

  const isTimerActive =
    timerSnapshot.status === 'running' || timerSnapshot.status === 'paused';
  const currentScene = displayState?.scene === 'ceremony' ? 'ceremony' : 'scoreboard';

  const handleScene = async (scene: 'scoreboard' | 'ceremony') => {
    const result = await setScene(scene);
    if (result.success) {
      showFeedback({
        type: 'success',
        message:
          scene === 'ceremony'
            ? 'La proyección cambió a la ceremonia con la última publicación oficial.'
            : 'La proyección volvió al marcador de grupos.',
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo cambiar la escena.',
      });
    }
  };

  const handleStart = async () => {
    const result = await startTimer(minutes, seconds);
    if (result.success) {
      showFeedback({ type: 'success', message: 'Contador iniciado.' });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo iniciar el contador.',
      });
    }
  };

  const handlePause = async () => {
    const result = await pauseTimer();
    if (result.success) {
      showFeedback({ type: 'success', message: 'Contador pausado.' });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo pausar el contador.',
      });
    }
  };

  const handleResume = async () => {
    const result = await resumeTimer();
    if (result.success) {
      showFeedback({ type: 'success', message: 'Contador reanudado.' });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo reanudar el contador.',
      });
    }
  };

  const handleStop = async () => {
    const result = await stopTimer();
    if (result.success) {
      showFeedback({ type: 'success', message: 'Contador detenido y oculto.' });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo detener el contador.',
      });
    }
  };

  const handleAddThirty = async () => {
    const result = await addThirtySeconds();
    if (result.success) {
      setAddFlash((value) => value + 1);
      showFeedback({
        type: 'success',
        message: 'Se sumaron 30 segundos al contador activo.',
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudieron sumar 30 segundos.',
      });
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge variant="info">Control móvil</Badge>
            <Badge variant={isConfigured ? 'success' : 'default'}>
              {isConfigured ? 'Sincronizado' : 'Modo demo local'}
            </Badge>
          </div>
          <h2 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Escena, ceremonia y contador
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            {competition
              ? `${competition.name} · control compartido para /display.`
              : 'Control de la proyección pública.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading || isActing}
          >
            {isLoading ? 'Actualizando...' : 'Actualizar'}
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
      </div>

      {!canControl && (
        <div
          role="alert"
          className="rounded-xl border border-terracota/50 bg-terracota/15 p-3 text-xs text-ink"
        >
          Solo usuarios <strong>Admin</strong> y <strong>Superadmin</strong> pueden
          controlar escena y contador.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-xs font-semibold ${
            feedback.type === 'error'
              ? 'border-terracota/60 bg-terracota/15 text-ink'
              : 'border-salvia/50 bg-salvia/15 text-ink'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-terracota/50 bg-terracota/15 p-3 text-xs text-ink"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-ink">Escena de proyección</h3>
            <p className="text-xs text-muted">
              La ceremonia siempre usa la última publicación oficial vigente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge variant={currentScene === 'ceremony' ? 'warning' : 'success'}>
              Escena actual: {currentScene === 'ceremony' ? 'Ceremonia' : 'Marcador'}
            </Badge>
            {latestPublicationNumber ? (
              <Badge variant="info">Última versión N.º {latestPublicationNumber}</Badge>
            ) : (
              <Badge variant="default">Sin publicación oficial</Badge>
            )}
          </div>

          {!hasCeremonyPublication && (
            <p className="rounded-xl border border-arena/40 bg-arena/10 p-3 text-xs text-muted">
              Publica resultados en <strong className="text-ink">Resultados &amp;
              Ceremonia</strong> para habilitar “Presentar ganadores”.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!canControl || isActing || !hasCeremonyPublication}
              onClick={() => void handleScene('ceremony')}
              title={
                hasCeremonyPublication
                  ? 'Proyectar la ceremonia con la última publicación oficial'
                  : 'Primero publica resultados oficiales'
              }
            >
              🏆 Presentar ganadores
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              disabled={!canControl || isActing || currentScene === 'scoreboard'}
              onClick={() => void handleScene('scoreboard')}
            >
              ↙ Volver al marcador
            </Button>
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink">Contador de escena</h3>
              <p className="text-xs text-muted">
                Configura minutos y segundos. Si solo usas segundos se muestra
                únicamente SS.
              </p>
            </div>
            <Badge
              variant={
                timerSnapshot.status === 'expired'
                  ? 'danger'
                  : timerSnapshot.status === 'running'
                    ? 'success'
                    : timerSnapshot.status === 'paused'
                      ? 'info'
                      : 'default'
              }
            >
              {timerStatusLabel(timerSnapshot)}
            </Badge>
          </div>

          <div className="rounded-2xl border border-line bg-bg/70 px-4 py-4 text-center">
            {timerVisible ? (
              <motion.p
                key={timerSnapshot.status}
                initial={{ scale: 0.96, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`font-mono font-black leading-none tabular-nums ${
                  timerSnapshot.status === 'expired'
                    ? 'text-2xl text-terracota sm:text-3xl'
                    : 'text-4xl text-arena sm:text-5xl'
                }`}
              >
                {timerText}
              </motion.p>
            ) : (
              <p className="text-sm font-semibold text-muted">Contador detenido</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="timer-minutes"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Minutos
              </label>
              <input
                id="timer-minutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                step={1}
                value={minutes}
                disabled={!canControl || isActing}
                onChange={(event) => setMinutes(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              />
            </div>
            <div>
              <label
                htmlFor="timer-seconds"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
              >
                Segundos
              </label>
              <input
                id="timer-seconds"
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                step={1}
                value={seconds}
                disabled={!canControl || isActing}
                onChange={(event) => setSeconds(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-arena/60 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              variant="primary"
              disabled={!canControl || isActing}
              onClick={() => void handleStart()}
            >
              Iniciar contador
            </Button>
            {timerSnapshot.status === 'running' ? (
              <Button
                variant="secondary"
                disabled={!canControl || isActing}
                onClick={() => void handlePause()}
              >
                Pausar
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={
                  !canControl || isActing || timerSnapshot.status !== 'paused'
                }
                onClick={() => void handleResume()}
              >
                Reanudar
              </Button>
            )}
          </div>

          <div className="relative grid grid-cols-1 gap-2 sm:grid-cols-2">
            <motion.div
              animate={addFlash ? { scale: [1, 1.04, 1] } : { scale: 1 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            >
              <Button
                variant="outline"
                className={`w-full ${
                  isTimerActive
                    ? 'border-salvia/70 text-salvia hover:bg-salvia/15'
                    : ''
                }`}
                disabled={!canControl || isActing || !isTimerActive}
                onClick={() => void handleAddThirty()}
              >
                +30 s
              </Button>
            </motion.div>
            <Button
              variant="danger"
              disabled={!canControl || isActing || !timerVisible}
              onClick={() => void handleStop()}
            >
              Detener
            </Button>
            <AnimatePresence>
              {addFlash > 0 && (
                <motion.span
                  key={addFlash}
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  animate={{ opacity: 1, y: -22, scale: 1 }}
                  exit={{ opacity: 0, y: -32 }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                  className="pointer-events-none absolute left-1/4 top-0 -translate-x-1/2 text-xs font-black text-salvia"
                >
                  +30 s
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          <p className="text-[11px] text-muted">
            +30 s solo está disponible mientras el contador está activo (en
            marcha o pausado). El estado se sincroniza con la hora del servidor.
          </p>
        </Card>
      </div>
    </div>
  );
};
