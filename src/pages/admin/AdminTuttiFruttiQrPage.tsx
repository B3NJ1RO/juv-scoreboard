import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import type { TuttiFruttiTokenInfo } from '@/types/tuttiFrutti';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingScreen,
} from '@/components/common';
import { useTuttiFruttiAdmin } from '@/hooks';
import {
  buildPublicPlayUrl,
  copyTextToClipboard,
  formatDateTime,
  isLocalhostUrl,
} from '@/utils';

interface TokenQrCardProps {
  token: TuttiFruttiTokenInfo;
  url: string;
  isLocal: boolean;
}

const TokenQrCard: React.FC<TokenQrCardProps> = ({ token, url, isLocal }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setQrDataUrl(null);
    setQrError(null);

    QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 520,
      color: {
        dark: '#1C2223',
        light: '#F2EFE7',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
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
  }, [url]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(url);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const isClaimed = Boolean(token.claimedDeviceId);

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="h-4 w-4 shrink-0 rounded-full border border-line"
            style={{ backgroundColor: token.groupColor }}
          />
          <div className="min-w-0">
            <h3 className="truncate text-base font-black text-ink" title={token.groupName}>
              {token.groupName}
            </h3>
            <p className="text-[11px] text-muted">
              QR fijo del grupo · úsalo en cada ronda
            </p>
          </div>
        </div>
        <Badge variant={isClaimed ? 'success' : 'info'}>
          {isClaimed ? 'Vinculado' : 'Disponible'}
        </Badge>
      </div>

      <div className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-bg/50 p-3">
        {qrError ? (
          <p role="alert" className="py-8 text-xs font-semibold text-terracota">
            {qrError}
          </p>
        ) : !qrDataUrl ? (
          <div className="flex h-48 w-48 items-center justify-center text-xs text-muted">
            Generando QR…
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-ink p-2.5 shadow-lg">
            <img
              src={qrDataUrl}
              alt={`Código QR para ${token.groupName}`}
              className="h-44 w-44 sm:h-48 sm:w-48"
            />
          </div>
        )}
        <p className="text-center text-[11px] text-muted">
          {isClaimed && token.claimedAt
            ? `Vinculado el ${formatDateTime(token.claimedAt)}`
            : 'El primer dispositivo que escanee este QR queda vinculado.'}
        </p>
      </div>

      <div className="break-all rounded-xl border border-line bg-bg/70 p-2 font-mono text-[10px] text-muted">
        {url}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => void handleCopy()}>
          {copied ? 'Enlace copiado ✓' : 'Copiar enlace'}
        </Button>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-line"
        >
          Abrir enlace ↗
        </a>
      </div>
      {isLocal && (
        <p className="text-[11px] font-semibold text-arena">
          Enlace local (localhost): un celular no podrá abrirlo salvo en la
          misma red. Configura VITE_PUBLIC_APP_URL con tu dominio público.
        </p>
      )}
    </Card>
  );
};

export const AdminTuttiFruttiQrPage: React.FC = () => {
  const {
    adminState,
    isLoading,
    isActing,
    error,
    canOperate,
    refresh,
    ensureTokens,
  } = useTuttiFruttiAdmin();
  const [tokensRequested, setTokensRequested] = useState(false);

  useEffect(() => {
    if (!adminState || tokensRequested) return;
    setTokensRequested(true);
    void ensureTokens();
  }, [adminState, ensureTokens, tokensRequested]);

  const configuredUrl =
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  const origin =
    typeof window !== 'undefined' ? window.location.origin : undefined;

  const tokenCards = useMemo(() => {
    const tokens = adminState?.tokens ?? [];
    return tokens.map((token) => {
      const url = buildPublicPlayUrl({
        configuredUrl,
        origin,
        token: token.token,
      });
      return { token, url };
    });
  }, [adminState?.tokens, configuredUrl, origin]);

  const anyLocal = tokenCards.some((card) => isLocalhostUrl(card.url));
  const claimedCount = (adminState?.tokens ?? []).filter((token) =>
    Boolean(token.claimedDeviceId)
  ).length;

  if (!canOperate) {
    return (
      <Card className="border-terracota/50 bg-terracota/10">
        <h2 className="text-lg font-black text-ink">Acceso restringido</h2>
        <p className="mt-1 text-sm text-muted">
          Tu rol no tiene permiso para gestionar los QR de Tutti Frutti.
        </p>
      </Card>
    );
  }

  if (isLoading && !adminState) {
    return (
      <div className="py-10">
        <LoadingScreen
          message="Preparando códigos QR…"
          submessage="Asegurando un enlace fijo por grupo"
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge variant="warning">Tutti Frutti</Badge>
            <Badge variant="info">Un dispositivo por grupo</Badge>
            <Badge variant="success">
              {claimedCount} / {adminState?.tokens.length ?? 0} vinculados
            </Badge>
          </div>
          <h2 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
            QR de grupos · Tutti Frutti
          </h2>
          <p className="max-w-3xl text-xs text-muted sm:text-sm">
            Cada grupo tiene un enlace fijo <code>/play/:token</code>. El primer
            dispositivo que lo abre queda vinculado y los demás dispositivos son
            rechazados. Los QR no cambian entre rondas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/tutti-frutti"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-line"
          >
            ← Volver a Tutti Frutti
          </Link>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
          >
            Imprimir QR
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={isActing}
            onClick={() => void refresh()}
          >
            Actualizar
          </Button>
        </div>
      </div>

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

      {anyLocal && (
        <div
          role="alert"
          className="rounded-xl border border-arena/55 bg-arena/10 p-3.5 text-xs text-muted"
        >
          <p className="font-bold text-arena">
            Atención: los enlaces apuntan a localhost.
          </p>
          <p className="mt-1">
            Los celulares no podrán abrir el QR salvo que estén en la misma red.
            Configura <code className="text-ink">VITE_PUBLIC_APP_URL</code> con
            tu dominio público (HTTPS) antes de compartir o imprimir los QR.
          </p>
        </div>
      )}

      {tokenCards.length === 0 ? (
        <EmptyState
          icon="📱"
          title="Sin grupos con QR"
          description="Necesitas al menos un grupo activo en la competencia para generar sus códigos QR."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tokenCards.map(({ token, url }) => (
            <TokenQrCard
              key={token.id}
              token={token}
              url={url}
              isLocal={isLocalhostUrl(url)}
            />
          ))}
        </div>
      )}

      <Card className="space-y-2 text-xs text-muted">
        <h3 className="text-sm font-black text-ink">Cómo funciona el acceso</h3>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Entrega o proyecta el QR del grupo antes de la ronda. El enlace abre
            la página pública de respuestas sin login.
          </li>
          <li>
            El primer dispositivo que abre el enlace queda vinculado al grupo.
            Si otro dispositivo intenta usar el mismo QR, verá un rechazo.
          </li>
          <li>
            Durante la ronda, el grupo escribe sus respuestas para las 7
            secciones y pulsa enviar una sola vez.
          </li>
          <li>
            Cada envío acelera el contador restante: el tiempo se divide entre 2
            (x2, x4, x8…).
          </li>
        </ol>
      </Card>
    </div>
  );
};
