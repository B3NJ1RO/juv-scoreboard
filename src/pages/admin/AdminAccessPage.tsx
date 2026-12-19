import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { buildPublicDisplayUrl, isLocalhostUrl } from '@/utils';
import { Badge, Button, Card, LoadingScreen } from '@/components/common';

export const AdminAccessPage: React.FC = () => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const displayUrl = useMemo(() => {
    const configured = import.meta.env.VITE_PUBLIC_APP_URL;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : null;
    return buildPublicDisplayUrl({ configuredUrl: configured, origin });
  }, []);

  const isLocal = useMemo(() => isLocalhostUrl(displayUrl), [displayUrl]);

  useEffect(() => {
    let cancelled = false;
    setQrDataUrl(null);
    setQrError(null);

    QRCode.toDataURL(displayUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 640,
      color: {
        dark: '#1C2223',
        light: '#F2EFE7',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setQrError(
          error instanceof Error
            ? error.message
            : 'No se pudo generar el código QR.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [displayUrl]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(displayUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = displayUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="border-b border-line pb-3">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge variant="info">Acceso público</Badge>
          <Badge variant="success">Sin login ni registro</Badge>
        </div>
        <h2 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
          Enlace y QR para observadores
        </h2>
        <p className="text-xs text-muted sm:text-sm">
          Un único enlace reutilizable que abre directamente <code>/display</code>.
          No requiere cuenta ni registro y se actualiza en tiempo real.
        </p>
      </div>

      {isLocal && (
        <div
          role="alert"
          className="rounded-xl border border-arena/55 bg-arena/10 p-3.5 text-xs text-muted"
        >
          <p className="font-bold text-arena">
            Atención: el enlace apunta a localhost.
          </p>
          <p className="mt-1">
            Un celular no podrá abrir <code>{displayUrl}</code> salvo que uses la
            misma red y una IP accesible. Configura{' '}
            <code className="text-ink">VITE_PUBLIC_APP_URL</code> con tu dominio
            público (HTTPS) y vuelve a construir/desplegar la app antes de imprimir
            o compartir el QR.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="flex flex-col items-center justify-center gap-4 text-center">
          {qrError ? (
            <p role="alert" className="text-xs font-semibold text-terracota">
              {qrError}
            </p>
          ) : !qrDataUrl ? (
            <LoadingScreen
              message="Generando código QR..."
              submessage="Codificando el enlace público de proyección"
            />
          ) : (
            <>
              <div className="rounded-3xl border border-line bg-ink p-3 shadow-xl">
                <img
                  src={qrDataUrl}
                  alt={`Código QR para abrir ${displayUrl}`}
                  className="h-[clamp(13rem,42vw,20rem)] w-[clamp(13rem,42vw,20rem)]"
                />
              </div>
              <p className="text-xs text-muted">
                Los observadores pueden escanearlo cuantas veces quieran durante el
                evento.
              </p>
            </>
          )}
        </Card>

        <Card className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-ink">Enlace público</h3>
            <p className="text-xs text-muted">
              Compártelo por WhatsApp, redes o pégalo en la pantalla de bienvenida.
            </p>
          </div>

          <div className="break-all rounded-xl border border-line bg-bg/70 p-3 font-mono text-xs text-ink">
            {displayUrl}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="primary" onClick={() => void handleCopy()}>
              {copied ? 'Enlace copiado ✓' : 'Copiar enlace'}
            </Button>
            <Link
              to="/display"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-ink hover:bg-line"
            >
              Abrir /display ↗
            </Link>
          </div>

          <div className="space-y-2 border-t border-line pt-4 text-xs text-muted">
            <p className="font-semibold text-ink">Cómo funciona</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                El QR se genera localmente en el navegador; no se envía a ningún
                servicio externo ni de pago.
              </li>
              <li>
                La URL se toma de{' '}
                <code className="text-ink">VITE_PUBLIC_APP_URL</code>. Si no está
                definida se usa el origen actual de la app.
              </li>
              <li>
                Los observadores solo visualizan la proyección; nunca pueden
                controlar escena, ceremonia ni contador.
              </li>
              <li>
                Para el control móvil autorizado usa{' '}
                <Link
                  to="/admin/control"
                  className="font-semibold text-azulgris hover:text-arena"
                >
                  /admin/control
                </Link>
                .
              </li>
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
};
