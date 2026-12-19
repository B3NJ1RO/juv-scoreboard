import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { QUICK_POINTS } from '@/utils';
import {
  MAX_MOVEMENT_REASON_LENGTH,
  parseScoreInput,
  validateMovementReason,
} from '@/domain/scoring';

export interface BulkActionPanelProps {
  canRecord: boolean;
  isPending?: boolean;
  onBulkPoints?: (delta: number, reason?: string) => void;
}

export const BulkActionPanel: React.FC<BulkActionPanelProps> = ({
  canRecord,
  isPending = false,
  onBulkPoints,
}) => {
  const [customAmount, setCustomAmount] = useState('');
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const disabled = !canRecord || isPending;

  const handleQuick = (points: number) => {
    const reasonError = validateMovementReason(note);
    if (reasonError) {
      setLocalError(reasonError);
      return;
    }
    setLocalError(null);
    onBulkPoints?.(points, note);
  };

  const handleCustomSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = parseScoreInput(customAmount);
    if (!validation.valid || validation.value === null) {
      setLocalError(validation.error ?? 'Cantidad inválida.');
      return;
    }
    const reasonError = validateMovementReason(note);
    if (reasonError) {
      setLocalError(reasonError);
      return;
    }
    setLocalError(null);
    onBulkPoints?.(validation.value, note);
    setCustomAmount('');
  };

  return (
    <Card className="border-line bg-surface/90">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
            <span>⚡</span> Acciones Globales
          </h4>
          <p className="mt-0.5 text-xs text-muted">
            Aplica la misma cantidad a todos los grupos activos.
          </p>
        </div>
      </div>

      <div className="space-y-3 pt-3">
        {!canRecord && (
          <div className="rounded-lg border border-line bg-bg p-2.5 text-[11px] text-muted">
            Tu rol puede consultar, pero no registrar puntos.
          </div>
        )}

        <div>
          <label
            htmlFor="bulk-note"
            className="mb-1 block text-[11px] font-semibold text-muted"
          >
            Nota opcional para todos los movimientos
          </label>
          <input
            id="bulk-note"
            type="text"
            value={note}
            maxLength={MAX_MOVEMENT_REASON_LENGTH}
            onChange={(event) => setNote(event.target.value)}
            disabled={disabled}
            placeholder="Ej. Puntuación general de la dinámica"
            className="min-h-11 w-full rounded-xl border border-line bg-bg px-2.5 py-1.5 text-xs text-ink placeholder:text-muted/60 focus:outline-none focus:ring-1 focus:ring-arena disabled:opacity-50"
          />
        </div>

        <div>
          <div className="mb-1.5 text-xs font-semibold text-muted">
            Aplicar rápido:
          </div>
          <div className="grid grid-cols-3 gap-2">
            {QUICK_POINTS.map((points) => (
              <motion.button
                key={`bulk-add-${points}`}
                type="button"
                whileHover={disabled ? undefined : { scale: 1.03 }}
                whileTap={disabled ? undefined : { scale: 0.96 }}
                onClick={() => handleQuick(points)}
                disabled={disabled}
                className="min-h-11 cursor-pointer rounded-lg border border-salvia/50 bg-salvia/15 px-2 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-salvia/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                +{points} a todos
              </motion.button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {QUICK_POINTS.map((points) => (
              <motion.button
                key={`bulk-sub-${points}`}
                type="button"
                whileHover={disabled ? undefined : { scale: 1.03 }}
                whileTap={disabled ? undefined : { scale: 0.96 }}
                onClick={() => handleQuick(-points)}
                disabled={disabled}
                className="min-h-11 cursor-pointer rounded-lg border border-terracota/50 bg-terracota/15 px-2 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-terracota/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                -{points} a todos
              </motion.button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCustomSubmit} className="space-y-2 border-t border-line pt-2">
          <label
            htmlFor="bulk-custom"
            className="block text-[11px] font-semibold text-muted"
          >
            Cantidad personalizada (positiva o negativa)
          </label>
          <div className="flex gap-2">
            <input
              id="bulk-custom"
              type="text"
              inputMode="numeric"
              value={customAmount}
              onChange={(event) => setCustomAmount(event.target.value)}
              disabled={disabled}
              placeholder="Ej. 25 o -15"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-muted/60 focus:outline-none focus:ring-1 focus:ring-arena disabled:opacity-50"
            />
            <Button type="submit" size="sm" disabled={disabled}>
              {isPending ? 'Aplicando...' : 'Aplicar'}
            </Button>
          </div>
        </form>

        {localError && (
          <p role="alert" className="text-[11px] font-medium text-terracota">
            {localError}
          </p>
        )}
      </div>
    </Card>
  );
};
