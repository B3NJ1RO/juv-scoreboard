import React from 'react';
import { motion } from 'framer-motion';

export interface DisplayTickerProps {
  message?: string;
  meta?: string;
}

export const DisplayTicker: React.FC<DisplayTickerProps> = ({
  message = 'Esperando el primer movimiento de puntuación…',
  meta = 'OBS · Proyección independiente',
}) => {
  return (
    <motion.footer
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full shrink-0 mt-[clamp(0.5rem,1vh,0.9rem)] py-[clamp(0.45rem,0.8vh,0.75rem)] px-[clamp(0.7rem,1.2vw,1.2rem)] rounded-xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm flex items-center justify-between gap-3 text-[clamp(0.58rem,0.78vw,0.82rem)] text-slate-300 overflow-hidden"
    >
      <div className="flex items-center gap-2 overflow-hidden min-w-0">
        <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 font-bold uppercase tracking-wider text-[clamp(0.48rem,0.62vw,0.65rem)] border border-indigo-800 shrink-0">
          Actividad
        </span>
        <span className="truncate text-slate-200 font-medium">{message}</span>
      </div>

      <div className="text-[clamp(0.48rem,0.62vw,0.65rem)] text-slate-500 shrink-0 font-mono hidden sm:block">
        {meta}
      </div>
    </motion.footer>
  );
};
