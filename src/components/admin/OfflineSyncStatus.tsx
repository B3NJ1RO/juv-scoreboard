import React, { useState } from 'react';
import { useOfflineSync } from '@/hooks';
import { useAuth } from '@/hooks';
import { Badge, Button } from '@/components/common';
import { formatDateTime, formatPoints, formatTimestamp } from '@/utils';
import type { OutboxOperation } from '@/services/offline';

const OPERATION_LABELS: Record<OutboxOperation['type'], string> = {
  record_score: 'Registro individual',
  record_bulk_score: 'Puntuación global',
  undo_movement: 'Reversión',
};

function describeOperation(operation: OutboxOperation): string {
  if (operation.type === 'record_score') {
    return `${formatPoints(operation.payload.points)} pts · ${
      operation.payload.operationType === 'quick' ? 'rápido' : 'personalizado'
    }`;
  }
  if (operation.type === 'record_bulk_score') {
    return `${formatPoints(operation.payload.points)} pts a ${
      operation.payload.targetGroupIds.length
    } grupos activos`;
  }
  return `Movimiento ${operation.payload.movementId.slice(0, 8)}…`;
}

export const OfflineSyncStatus: React.FC = () => {
  const { isConfigured, isOnline, syncState, syncNow, retryConflict, discardConflict } =
    useOfflineSync();
  const { role } = useAuth();
  const [busyOperationId, setBusyOperationId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!isConfigured) return null;

  const conflicts = syncState.operations.filter(
    (operation) => operation.status === 'conflict'
  );
  const queued = syncState.operations.filter(
    (operation) =>
      operation.status === 'pending' || operation.status === 'syncing'
  );
  const retrying = queued.filter(
    (operation) => operation.status === 'pending' && operation.attempts > 0
  );
  const retryOperation = retrying[0] ?? null;

  const statusVariant = !isOnline
    ? 'warning'
    : conflicts.length > 0
      ? 'danger'
      : syncState.isSyncing || queued.length > 0
        ? 'warning'
        : 'success';

  const statusLabel = !isOnline
    ? 'Sin conexión'
    : conflicts.length > 0
      ? `${conflicts.length} conflicto${conflicts.length === 1 ? '' : 's'}`
      : syncState.isSyncing || queued.length > 0
        ? syncState.isSyncing
          ? 'Sincronizando…'
          : `${queued.length} pendiente${queued.length === 1 ? '' : 's'}`
        : 'En línea · sincronizado';

  const handleSyncNow = async () => {
    setActionError(null);
    setIsRunning(true);
    try {
      await syncNow();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No se pudo ejecutar la sincronización.'
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleResolve = async (
    operationId: string,
    action: 'retry' | 'discard'
  ) => {
    setActionError(null);
    setBusyOperationId(operationId);
    try {
      const resolved =
        action === 'retry'
          ? await retryConflict(operationId)
          : await discardConflict(operationId);
      if (!resolved) {
        setActionError(
          'La operación ya no está en conflicto o fue modificada por otra pestaña.'
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No se pudo resolver el conflicto.'
      );
    } finally {
      setBusyOperationId(null);
    }
  };

  return (
    <section
      aria-label="Estado de conexión y sincronización offline"
      aria-live="polite"
      className="mb-5 rounded-2xl border border-line bg-surface/85 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <Badge variant={statusVariant}>{statusLabel}</Badge>
          {queued.length > 0 && (
            <span>
              Cola local: <strong className="text-ink">{queued.length}</strong>
            </span>
          )}
          {syncState.syncedCount > 0 && (
            <span>
              Recibos recientes: {syncState.syncedCount}
            </span>
          )}
          {syncState.lastSyncedAt && (
            <span>Última confirmación: {formatTimestamp(syncState.lastSyncedAt)}</span>
          )}
          {syncState.nextRetryAt && queued.length > 0 && isOnline && (
            <span>Próximo reintento: {formatTimestamp(syncState.nextRetryAt)}</span>
          )}
          <span className="hidden text-muted/70 sm:inline">· {role}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOnline && queued.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={syncState.isSyncing || isRunning}
              onClick={() => void handleSyncNow()}
            >
              {syncState.isSyncing || isRunning
                ? 'Sincronizando…'
                : 'Sincronizar ahora'}
            </Button>
          )}
          {retryOperation && (
            <span className="text-[11px] text-arena">
              Reintentando sin duplicar (intento {retryOperation.attempts})
            </span>
          )}
        </div>
      </div>

      {(!isOnline || queued.length > 0 || conflicts.length > 0 || syncState.lastError) && (
        <div className="space-y-2 border-t border-line/70 px-3 py-2.5 text-[11px] text-muted sm:px-4">
          {!isOnline && (
            <p>
              <strong className="text-ink">Trabajas sin conexión.</strong> Los
              movimientos se guardan en este dispositivo (IndexedDB) y se
              sincronizarán automáticamente al recuperar Internet. Las
              acciones de grupos, reinicios y borrado de historial requieren
              conexión.
            </p>
          )}
          {isOnline && queued.length > 0 && (
            <p>
              Hay operaciones locales <strong className="text-ink">pendientes de confirmación</strong>{' '}
              por Supabase. No se marcan como sincronizadas hasta recibir la
              respuesta del servidor; los reintentos usan una clave de
              idempotencia para no duplicar movimientos.
            </p>
          )}
          {syncState.lastError && queued.length > 0 && (
            <p className="text-arena">
              Último error: {syncState.lastError}
            </p>
          )}
          {actionError && (
            <p role="alert" className="text-terracota">
              {actionError}
            </p>
          )}
          {conflicts.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-terracota">
                Conflictos detectados: requieren tu decisión antes de continuar.
              </p>
              {conflicts.map((operation) => (
                <div
                  key={operation.id}
                  className="rounded-xl border border-terracota/50 bg-terracota/10 p-3 text-xs text-ink"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold">
                        {OPERATION_LABELS[operation.type]} ·{' '}
                        {describeOperation(operation)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Encolado {formatDateTime(operation.createdAt)}
                        {operation.conflict?.code
                          ? ` · código ${operation.conflict.code}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-11"
                        disabled={busyOperationId === operation.id}
                        onClick={() =>
                          void handleResolve(operation.id, 'retry')
                        }
                        title="Volver a intentar la operación con la misma clave de idempotencia"
                      >
                        Reintentar
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        className="min-h-11"
                        disabled={busyOperationId === operation.id}
                        onClick={() =>
                          void handleResolve(operation.id, 'discard')
                        }
                        title="Descartar la operación local sin escribir en Supabase"
                      >
                        Descartar
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-terracota">
                    {operation.conflict?.message ?? operation.lastError}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
