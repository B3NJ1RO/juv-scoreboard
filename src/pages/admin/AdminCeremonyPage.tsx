import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildCeremonyStandingsFromGroups,
  buildCeremonyStandingsFromResults,
} from '@/domain/ceremony';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingScreen,
  Modal,
} from '@/components/common';
import { useAdminCeremony, useAuth } from '@/hooks';
import { formatDateTime, resolveOperatorName } from '@/utils';

interface Feedback {
  type: 'success' | 'error';
  message: string;
}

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
    error,
    refresh,
    publishResults,
    canPublish,
  } = useAdminCeremony();

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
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

  const activeGroupCount = previewStandings.length;
  const previewTies = previewStandings.filter((entry) => entry.isTied);
  const nextPublicationNumber =
    Math.max(0, ...publications.map((item) => item.publication_number)) + 1;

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
      const number = result.publication?.publication_number ?? nextPublicationNumber;
      setIsConfirmOpen(false);
      showFeedback({
        type: 'success',
        message: `Resultados publicados como versión N.º ${number}. La ceremonia ya puede proyectarse en /display/ceremony.`,
      });
    } else {
      setPublishError(result.error ?? 'No se pudieron publicar los resultados.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-fuchsia-950 text-fuchsia-300 border border-fuchsia-800">
              Resultados &amp; Ceremonia
            </span>
            <Badge variant={isConfigured ? 'info' : 'default'}>
              {isConfigured
                ? status === 'SUBSCRIBED'
                  ? 'En vivo'
                  : status
                : 'Modo demo local'}
            </Badge>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
            Publicación de Resultados
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            {competition
              ? `${competition.name} · cierra la clasificación oficial sin detener la competencia.`
              : 'Clasificación definitiva, historial de publicaciones y ceremonia.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading || isPublishing}
          >
            {isLoading ? 'Actualizando...' : 'Actualizar'}
          </Button>
          <Link
            to="/display/ceremony"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-slate-800 text-fuchsia-300 hover:bg-fuchsia-950 hover:text-fuchsia-200 border border-slate-700 hover:border-fuchsia-700/60 transition-colors"
          >
            <span>🏆</span>
            <span>Abrir Ceremonia OBS ↗</span>
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs font-semibold ${
            feedback.type === 'error'
              ? 'bg-rose-950/70 border-rose-800 text-rose-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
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
        <div className="space-y-4">
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-sm"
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
              className="p-3 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-xs"
            >
              {error}
            </div>
          )}

          {!canPublish && (
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
              Tu rol permite consultar la clasificación y el historial, pero solo{' '}
              <strong className="text-slate-200">Admin</strong> y{' '}
              <strong className="text-slate-200">Superadmin</strong> pueden publicar
              resultados oficiales.
            </div>
          )}

          {/* Métricas operativas */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="p-4 border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Grupos activos en la instantánea
              </p>
              <p className="text-2xl font-black text-white mt-1">
                {activeGroupCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Los grupos inactivos no se publican.
              </p>
            </Card>
            <Card className="p-4 border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Publicaciones oficiales
              </p>
              <p className="text-2xl font-black text-white mt-1">
                {publications.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Próxima versión: N.º {nextPublicationNumber}
              </p>
            </Card>
            <Card className="p-4 border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Empates detectados (vista previa)
              </p>
              <p className="text-2xl font-black text-white mt-1">
                {previewTies.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Ranking de competencia 1-2-2-4.
              </p>
            </Card>
          </div>

          {groups.length === 0 && competition ? (
            <EmptyState
              title="Sin grupos para clasificar"
              description="Configura al menos los grupos mínimos de la competencia antes de publicar resultados."
              actionLabel="Ir a configuración de grupos"
              onAction={() => {
                window.location.assign('/admin/settings');
              }}
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-5">
              {/* Vista previa */}
              <Card className="border-slate-800 p-0 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Vista previa de clasificación
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Refleja los puntajes actuales; aún no está publicada.
                    </p>
                  </div>
                  <Badge variant="warning">Borrador no publicado</Badge>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Puesto</th>
                        <th className="py-2.5 px-3 font-semibold">Grupo</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Puntos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {previewStandings.map((entry) => (
                        <tr key={entry.groupId} className="hover:bg-slate-800/30">
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-300 whitespace-nowrap">
                            {entry.rank}°
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: entry.groupColor }}
                              />
                              <span className="font-semibold text-white truncate">
                                {entry.groupName}
                              </span>
                              {entry.isTied && (
                                <Badge variant="warning">Empate</Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-white whitespace-nowrap">
                            {entry.score} pts
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 sm:p-5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-400">
                    Se publicará una copia inmutable con nombres, colores y puntajes
                    del momento. Las puntuaciones posteriores no alterarán esta
                    versión.
                  </p>
                  <Button
                    variant="primary"
                    onClick={openConfirm}
                    disabled={!canPublish || activeGroupCount === 0 || isPublishing}
                    title={
                      canPublish
                        ? 'Publicar clasificación oficial'
                        : 'Solo Admin y Superadmin pueden publicar'
                    }
                  >
                    {isPublishing
                      ? 'Publicando...'
                      : `Publicar versión N.º ${nextPublicationNumber}`}
                  </Button>
                </div>
              </Card>

              {/* Publicación vigente */}
              <Card className="border-slate-800 p-0 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Última publicación oficial
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {latestPublication
                        ? `Versión N.º ${latestPublication.publication_number} · ${formatDateTime(
                            latestPublication.published_at
                          )}`
                        : 'Aún no hay una clasificación publicada.'}
                    </p>
                  </div>
                  {latestPublication ? (
                    <Badge variant="success">Copia inmutable</Badge>
                  ) : (
                    <Badge variant="default">Sin publicar</Badge>
                  )}
                </div>

                {!latestPublication ? (
                  <div className="p-6 text-center space-y-2">
                    <div className="mx-auto w-12 h-12 rounded-2xl border border-slate-800 bg-slate-950 flex items-center justify-center text-xl">
                      🔒
                    </div>
                    <p className="text-sm font-bold text-white">
                      Resultados ocultos en la ceremonia
                    </p>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      La pantalla <code className="text-slate-300">/display/ceremony</code>{' '}
                      no revelará posiciones ni puntajes hasta que se publique una
                      versión oficial.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Puesto</th>
                          <th className="py-2.5 px-3 font-semibold">Grupo</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Puntos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {publishedStandings.map((entry) => (
                          <tr key={entry.groupId} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-300 whitespace-nowrap">
                              {entry.rank}°
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: entry.groupColor }}
                                />
                                <span className="font-semibold text-white truncate">
                                  {entry.groupName}
                                </span>
                                {entry.isTied && (
                                  <Badge variant="warning">Empate</Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-white whitespace-nowrap">
                              {entry.score} pts
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* Historial de publicaciones */}
          <Card className="border-slate-800 p-0 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                Historial de publicaciones
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Cada publicación conserva su propia instantánea de resultados. Las
                versiones anteriores no se sobrescriben.
              </p>
            </div>

            {publications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Sin publicaciones registradas para esta competencia.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-[11px] border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Versión</th>
                      <th className="py-2.5 px-4 font-semibold">Fecha de publicación</th>
                      <th className="py-2.5 px-4 font-semibold">Publicado por</th>
                      <th className="py-2.5 px-4 font-semibold text-center">Grupos</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {publications.map((publication) => {
                      const isLatest = publication.id === latestPublication?.id;
                      return (
                        <tr
                          key={publication.id}
                          className="hover:bg-slate-800/30"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-white whitespace-nowrap">
                            N.º {publication.publication_number}
                          </td>
                          <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                            {formatDateTime(publication.published_at)}
                          </td>
                          <td className="py-3 px-4 text-slate-400">
                            {resolveOperatorName(publication.published_by, profiles)}
                          </td>
                          <td className="py-3 px-4 text-center text-slate-300 font-semibold">
                            {publication.results_count}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isLatest ? (
                              <Badge variant="success">Vigente</Badge>
                            ) : (
                              <Badge variant="default">Histórica</Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {previewStandings.length > 0 && competition && (
            <p className="text-[11px] text-slate-500">
              La competencia permanece en estado{' '}
              <span className="text-slate-400 font-semibold">
                {competition.status}
              </span>
              ; puedes seguir registrando puntuaciones después de publicar sin
              modificar la copia oficial ya emitida. La ceremonia mostrará siempre la
              versión vigente publicada más recientemente.
            </p>
          )}
        </>
      )}

      <Modal
        isOpen={isConfirmOpen}
        onClose={closeConfirm}
        title={`Publicar resultados · Versión N.º ${nextPublicationNumber}`}
        description="La instantánea se tomará en el momento en que confirmes."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={closeConfirm}
              disabled={isPublishing}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void confirmPublish()}
              disabled={isPublishing || !canPublish}
            >
              {isPublishing ? 'Publicando...' : 'Confirmar publicación'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 space-y-1.5 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Competencia:</span>
              <span className="font-bold text-white text-right">
                {competition?.name ?? '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Grupos a publicar:</span>
              <span className="font-semibold text-white">{activeGroupCount}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Empates detectados:</span>
              <span className="font-semibold text-white">{previewTies.length}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Puesto 1.º actual:</span>
              <span className="font-semibold text-amber-300 text-right">
                {previewStandings[0]
                  ? `${previewStandings[0].groupName} · ${previewStandings[0].score} pts`
                  : '—'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-indigo-950/50 border border-indigo-800/70 text-xs text-indigo-200 space-y-1.5">
            <p className="font-bold text-indigo-100">
              Qué ocurrirá al publicar
            </p>
            <p>
              Se guardará una copia inmutable de la clasificación con el ranking de
              competencia (empates con la misma posición) y quedará disponible para{' '}
              <code className="text-indigo-100">/display/ceremony</code>.
            </p>
            <p>
              La competencia seguirá aceptando puntuaciones. Esas puntuaciones no
              alterarán esta versión publicada; si publicas de nuevo se creará una
              nueva versión en el historial.
            </p>
          </div>

          {publishError && (
            <p role="alert" className="text-xs text-rose-300 font-medium">
              {publishError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
