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
    <Card className="bg-slate-900/90 border-slate-800">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <span>⚡</span> Acciones Globales
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Aplica la misma cantidad a todos los grupos activos.
          </p>
        </div>
      </div>

      <div className="pt-3 space-y-3">
        {!canRecord && (
          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
            Tu rol puede consultar, pero no registrar puntos.
          </div>
        )}

        <div>
          <label
            htmlFor="bulk-note"
            className="block text-[11px] font-semibold text-slate-400 mb-1"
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
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
          />
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-400 mb-1.5">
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
                className="py-1.5 px-2 rounded-lg text-xs font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 hover:bg-indigo-900 hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                +{points} a todos
              </motion.button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2">
            {QUICK_POINTS.map((points) => (
              <motion.button
                key={`bulk-sub-${points}`}
                type="button"
                whileHover={disabled ? undefined : { scale: 1.03 }}
                whileTap={disabled ? undefined : { scale: 0.96 }}
                onClick={() => handleQuick(-points)}
                disabled={disabled}
                className="py-1.5 px-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                -{points} a todos
              </motion.button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCustomSubmit} className="space-y-2 pt-2 border-t border-slate-800">
          <label
            htmlFor="bulk-custom"
            className="block text-[11px] font-semibold text-slate-400"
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
              className="min-w-0 flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
            />
            <Button type="submit" size="sm" disabled={disabled}>
              {isPending ? 'Aplicando...' : 'Aplicar'}
            </Button>
          </div>
        </form>

        {localError && (
          <p role="alert" className="text-[11px] text-rose-300 font-medium">
            {localError}
          </p>
        )}
      </div>
    </Card>
  );
};
