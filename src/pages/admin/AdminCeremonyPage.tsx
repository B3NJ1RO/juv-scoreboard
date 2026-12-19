import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CompetitionResultPublicationRow } from '@/types/database';
import {
  buildCeremonyStandingsFromGroups,
  buildCeremonyStandingsFromResults,
  type CeremonyStanding,
} from '@/domain/ceremony';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingScreen,
  Modal,
} from '@/components/common';
import { useAdminCeremony, useAuth, useDisplayControl } from '@/hooks';
import { formatDateTime, resolveOperatorName } from '@/utils';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

interface StandingsListProps {
  entries: CeremonyStanding[];
}

const StandingsList: React.FC<StandingsListProps> = ({ entries }) => (
  <ol className="divide-y divide-line/70">
    {entries.map((entry) => (
      <li
        key={entry.groupId}
        className="flex items-center justify-between gap-3 py-2 text-xs sm:text-sm"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="w-7 shrink-0 font-mono font-bold text-muted">
            {entry.rank}°
          </span>
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: entry.groupColor }}
          />
          <span className="truncate font-semibold text-ink">
            {entry.groupName}
          </span>
          {entry.isTied && <Badge variant="warning">Empate</Badge>}
        </div>
        <span className="shrink-0 font-mono font-bold text-ink">
          {entry.score} pts
        </span>
      </li>
    ))}
  </ol>
);

export const AdminCeremonyPage: React.FC = () => {
  const { isConfigured } = useAuth();
  const {
    competition,
    groups,
    profiles,
    publications,
    latestPublication,
    latestResults,
    status,
    isLoading,
    isPublishing,
    isDeleting,
    error,
    refresh,
    publishResults,
    deletePublication,
    canPublish,
    canDelete,
  } = useAdminCeremony();

  const {
    displayState,
    hasCeremonyPublication,
    latestPublicationNumber,
    isActing: isSceneActing,
    refresh: refreshControl,
    setScene,
  } = useDisplayControl();

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<CompetitionResultPublicationRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = useCallback((next: Feedback) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 5000);
  }, []);

  const previewStandings = useMemo(
    () => buildCeremonyStandingsFromGroups(groups),
    [groups]
  );

  const publishedStandings = useMemo(
    () => buildCeremonyStandingsFromResults(latestResults),
    [latestResults]
  );

  const nextPublicationNumber =
    Math.max(0, ...publications.map((item) => item.publication_number)) + 1;

  const currentScene =
    displayState?.scene === 'ceremony' && hasCeremonyPublication
      ? 'ceremony'
      : 'scoreboard';

  const openConfirm = () => {
    setPublishError(null);
    setIsConfirmOpen(true);
  };

  const closeConfirm = () => {
    if (isPublishing) return;
    setIsConfirmOpen(false);
    setPublishError(null);
  };

  const confirmPublish = async () => {
    setPublishError(null);
    const result = await publishResults();
    if (result.success) {
      const number =
        result.publication?.publication_number ?? nextPublicationNumber;
      setIsConfirmOpen(false);
      showFeedback({
        type: 'success',
        message: `Resultados publicados como versión N.º ${number}. Ya puedes presentar ganadores en /display.`,
      });
    } else {
      setPublishError(result.error ?? 'No se pudieron publicar los resultados.');
    }
  };

  const presentWinners = async () => {
    if (!latestPublication) {
      showFeedback({
        type: 'error',
        message: 'Publica resultados antes de presentar la ceremonia.',
      });
      return;
    }
    const result = await setScene('ceremony', latestPublication.id);
    if (result.success) {
      showFeedback({
        type: 'success',
        message: `Ceremonia presentada en /display con la versión N.º ${latestPublication.publication_number}.`,
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo presentar la ceremonia.',
      });
    }
  };

  const returnToScoreboard = async () => {
    const result = await setScene('scoreboard');
    if (result.success) {
      showFeedback({
        type: 'success',
        message: 'La proyección volvió al marcador de grupos.',
      });
    } else {
      showFeedback({
        type: 'error',
        message: result.error ?? 'No se pudo volver al marcador.',
      });
    }
  };

  const openDelete = (publication: CompetitionResultPublicationRow) => {
    setDeleteError(null);
    setDeleteTarget(publication);
  };

  const closeDelete = () => {
    if (isDeleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    const target = deleteTarget;
    const result = await deletePublication(target.id);
    if (result.success) {
      setDeleteTarget(null);
      await refreshControl().catch(() => {});
      showFeedback({
        type: 'success',
        message: `Versión N.º ${target.publication_number} eliminada del historial. La siguiente publicación usará un número nuevo.`,
      });
    } else {
      setDeleteError(
        result.error ?? 'No se pudo eliminar la versión del historial.'
      );
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-4 border-b border-line pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">Resultados &amp; Ceremonia</Badge>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured
                ? status === 'SUBSCRIBED'
                  ? 'En vivo'
                  : status
                : 'Modo demo local'}
            </Badge>
            <Badge variant={currentScene === 'ceremony' ? 'warning' : 'success'}>
              /display: {currentScene === 'ceremony' ? 'Ceremonia' : 'Marcador'}
            </Badge>
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            Publicación y ceremonia
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            {competition
              ? `${competition.name} · la ceremonia usa siempre la última publicación oficial.`
              : 'Clasificación definitiva, versiones e historial.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading || isPublishing}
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

      {isLoading ? (
        <LoadingScreen
          message="Cargando clasificación y publicaciones..."
          submessage="Sincronizando grupos, resultados e historial"
        />
      ) : error && !competition ? (
        <div className="space-y-3">
          <div
            role="alert"
            className="rounded-xl border border-terracota/50 bg-terracota/15 p-4 text-sm text-ink"
          >
            {error}
          </div>
          <Button variant="secondary" onClick={() => void refresh()}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-arena/50 bg-arena/10 p-3 text-xs text-muted"
            >
              {error}
            </div>
          )}

          {!canPublish && (
            <div className="rounded-xl border border-line bg-surface p-3 text-xs text-muted">
              Tu rol puede consultar la clasificación y el historial, pero solo{' '}
              <strong className="text-ink">Admin</strong> y{' '}
              <strong className="text-ink">Superadmin</strong> pueden publicar o
              presentar la ceremonia.
            </div>
          )}

          <Card className="flex flex-col gap-3 border-arena/30 bg-gradient-to-r from-surface via-surface to-arena/10 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-ink">Control de escena</h3>
              <p className="text-xs text-muted">
                “Presentar ganadores” cambia <code>/display</code> a la ceremonia
                oficial vigente. “Volver al marcador” restaura las franjas por
                grupo.
                {latestPublicationNumber
                  ? ` Última versión oficial: N.º ${latestPublicationNumber}.`
                  : ' Aún no hay publicación oficial.'}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:shrink-0">
              <Button
                variant="primary"
                disabled={
                  !canPublish ||
                  !latestPublication ||
                  isSceneActing ||
                  isDeleting
                }
                onClick={() => void presentWinners()}
              >
                🏆 Presentar ganadores
              </Button>
              <Button
                variant="outline"
                disabled={
                  !canPublish ||
                  isSceneActing ||
                  currentScene === 'scoreboard'
                }
                onClick={() => void returnToScoreboard()}
              >
                ↙ Volver al marcador
              </Button>
            </div>
          </Card>

          {groups.length === 0 && competition ? (
            <EmptyState
              title="Sin grupos para clasificar"
              description="Configura los grupos mínimos de la competencia antes de publicar resultados."
              actionLabel="Ir a configuración de grupos"
              onAction={() => {
                window.location.assign('/admin/settings');
              }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Card className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      Nueva publicación
                    </h3>
                    <p className="text-xs text-muted">
                      Instantánea inmutable de los {previewStandings.length} grupos
                      activos.
                    </p>
                  </div>
                  <Badge variant="warning">Borrador no publicado</Badge>
                </div>

                {previewStandings.length === 0 ? (
                  <p className="text-xs text-muted">
                    No hay grupos activos para clasificar.
                  </p>
                ) : (
                  <StandingsList entries={previewStandings} />
                )}

                <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-muted">
                    Las puntuaciones posteriores no alteran esta versión ya emitida.
                  </p>
                  <Button
                    variant="primary"
                    onClick={openConfirm}
                    disabled={
                      !canPublish ||
                      previewStandings.length === 0 ||
                      isPublishing
                    }
                  >
                    {isPublishing
                      ? 'Publicando...'
                      : `Publicar versión N.º ${nextPublicationNumber}`}
                  </Button>
                </div>
              </Card>

              <Card className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      Última publicación oficial
                    </h3>
                    <p className="text-xs text-muted">
                      {latestPublication
                        ? `Versión N.º ${latestPublication.publication_number} · ${formatDateTime(latestPublication.published_at)}`
                        : 'Aún no hay una clasificación publicada.'}
                    </p>
                  </div>
                  {latestPublication ? (
                    <Badge variant="success">Copia inmutable</Badge>
                  ) : (
                    <Badge variant="default">Sin publicar</Badge>
                  )}
                </div>

                {latestPublication ? (
                  <>
                    <p className="text-[11px] text-muted">
                      Publicada por{' '}
                      {resolveOperatorName(latestPublication.published_by, profiles)}
                    </p>
                    <StandingsList entries={publishedStandings} />
                  </>
                ) : (
                  <div className="space-y-1.5 rounded-xl border border-line bg-bg/60 p-4 text-center">
                    <p className="text-sm font-bold text-ink">
                      Resultados ocultos en la ceremonia
                    </p>
                    <p className="text-xs text-muted">
                      <code>/display</code> no revelará posiciones ni puntajes
                      hasta que publiques una versión oficial.
                    </p>
                  </div>
                )}
              </Card>
            </div>
          )}

          <Card className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-ink">
                Historial de versiones
              </h3>
              <p className="text-xs text-muted">
                Cada versión conserva su instantánea. Solo Superadmin puede borrar
                una versión con confirmación; los números borrados no se reutilizan.
              </p>
            </div>

            {publications.length === 0 ? (
              <p className="rounded-xl border border-line bg-bg/60 p-4 text-center text-xs text-muted">
                Sin publicaciones registradas para esta competencia.
              </p>
            ) : (
              <ul className="space-y-2">
                {publications.map((publication) => {
                  const isLatest = publication.id === latestPublication?.id;
                  return (
                    <li
                      key={publication.id}
                      className="flex flex-col gap-3 rounded-xl border border-line bg-bg/50 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-ink">
                            Versión N.º {publication.publication_number}
                          </span>
                          {isLatest ? (
                            <Badge variant="success">Vigente</Badge>
                          ) : (
                            <Badge variant="default">Histórica</Badge>
                          )}
                          <Badge variant="info">
                            {publication.results_count} grupos
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-muted">
                          {formatDateTime(publication.published_at)} ·{' '}
                          {resolveOperatorName(publication.published_by, profiles)}
                        </p>
                      </div>

                      {canDelete ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="self-start border border-terracota/40 text-terracota hover:bg-terracota/15 sm:self-auto"
                          disabled={isDeleting}
                          onClick={() => openDelete(publication)}
                        >
                          Eliminar versión
                        </Button>
                      ) : (
                        <span className="text-[11px] font-semibold text-muted">
                          Solo Superadmin puede eliminar
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      )}

      <Modal
        isOpen={isConfirmOpen}
        onClose={closeConfirm}
        title={`Publicar resultados · Versión N.º ${nextPublicationNumber}`}
        description="La instantánea se tomará en el momento en que confirmes."
        footer={
          <>
            <Button variant="outline" onClick={closeConfirm} disabled={isPublishing}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void confirmPublish()}
              disabled={isPublishing || !canPublish}
            >
              {isPublishing ? 'Publicando...' : 'Confirmar publicación'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5 rounded-xl border border-line bg-bg/60 p-3 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-muted">Competencia:</span>
              <span className="text-right font-bold text-ink">
                {competition?.name ?? '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Grupos a publicar:</span>
              <span className="font-semibold text-ink">
                {previewStandings.length}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Puesto 1.º actual:</span>
              <span className="text-right font-semibold text-arena">
                {previewStandings[0]
                  ? `${previewStandings[0].groupName} · ${previewStandings[0].score} pts`
                  : '—'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-arena/40 bg-arena/10 p-3 text-xs text-muted">
            <p className="font-bold text-ink">Qué ocurrirá al publicar</p>
            <p>
              Se guardará una copia inmutable con el ranking de competencia y
              quedará disponible para la escena de ceremonia de{' '}
              <code className="text-ink">/display</code>.
            </p>
            <p>
              La competencia seguirá aceptando puntuaciones sin alterar esta copia;
              una nueva publicación creará otra versión.
            </p>
          </div>

          {publishError && (
            <p role="alert" className="text-xs font-semibold text-terracota">
              {publishError}
            </p>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={closeDelete}
        title="Eliminar versión del historial"
        description="Solo Superadmin. Esta acción no se puede deshacer."
        footer={
          <>
            <Button variant="outline" onClick={closeDelete} disabled={isDeleting}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmDelete()}
              disabled={isDeleting}
            >
              {isDeleting ? 'Eliminando...' : 'Sí, eliminar versión'}
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-3 text-xs text-muted">
            <p>
              ¿Eliminar la <strong className="text-ink">Versión N.º{' '}
              {deleteTarget.publication_number}</strong> publicada el{' '}
              {formatDateTime(deleteTarget.published_at)}?
            </p>
            <div className="space-y-1.5 rounded-xl border border-terracota/45 bg-terracota/10 p-3">
              <p>
                Se borrarán su instantánea de resultados y su entrada del historial.
                El número de versión no se reutilizará: la próxima publicación usará
                un número nuevo.
              </p>
              <p>
                Si esta versión estaba proyectada en la ceremonia,{' '}
                <code>/display</code> volverá automáticamente al marcador.
              </p>
            </div>
            {deleteError && (
              <p role="alert" className="font-semibold text-terracota">
                {deleteError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
