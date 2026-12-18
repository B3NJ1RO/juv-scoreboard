import React from 'react';
import { motion } from 'framer-motion';

export interface DisplayTickerProps {
  message?: string;
}

export const DisplayTicker: React.FC<DisplayTickerProps> = ({
  message = '⚡ ¡Fénix Radiante ha sumado +50 pts por victoria en dinámica de relevos!',
}) => {
  return (
    <motion.footer
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full mt-6 py-2.5 px-4 rounded-xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm flex items-center justify-between text-xs text-slate-300 overflow-hidden"
    >
      <div className="flex items-center gap-2 overflow-hidden truncate">
        <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-400 font-bold uppercase tracking-wider text-[10px] border border-indigo-800 shrink-0">
          Actividad
        </span>
        <span className="truncate text-slate-200 font-medium">
          {message}
        </span>
      </div>

      <div className="text-[11px] text-slate-500 shrink-0 ml-4 font-mono hidden sm:block">
        OBS Ready &bull; 1080p / 4K
      </div>
    </motion.footer>
  );
};
