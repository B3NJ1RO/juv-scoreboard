import React from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/common/Card';
import { QUICK_POINTS } from '@/utils';

export interface BulkActionPanelProps {
  onBulkPoints?: (delta: number) => void;
}

export const BulkActionPanel: React.FC<BulkActionPanelProps> = ({ onBulkPoints }) => {
  return (
    <Card className="bg-slate-900/90 border-slate-800">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <span>⚡</span> Acciones Globales en Lote
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Aplica puntos a todos los grupos simultáneamente
          </p>
        </div>
      </div>

      <div className="pt-3 space-y-2">
        <div className="text-xs font-semibold text-slate-400">Sumar a todos:</div>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`bulk-add-${points}`}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onBulkPoints?.(points)}
              className="py-1.5 px-2 rounded-lg text-xs font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 hover:bg-indigo-900 hover:text-white transition-colors cursor-pointer"
            >
              +{points} a todos
            </motion.button>
          ))}
        </div>

        <div className="text-xs font-semibold text-slate-400 pt-1">Restar a todos:</div>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`bulk-sub-${points}`}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onBulkPoints?.(-points)}
              className="py-1.5 px-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
            >
              -{points} a todos
            </motion.button>
          ))}
        </div>
      </div>
    </Card>
  );
};
