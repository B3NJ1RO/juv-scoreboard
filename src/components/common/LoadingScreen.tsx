import React from 'react';
import { motion } from 'framer-motion';

export interface LoadingScreenProps {
  message?: string;
  submessage?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  message = 'Cargando Scoreboard...',
  submessage = 'Sincronizando grupos y puntuaciones en tiempo real',
}) => {
  return (
    <div className="min-h-[300px] w-full select-none flex flex-col items-center justify-center p-6 text-center">
      <div className="relative flex items-center justify-center">
        <motion.div
          animate={{ scale: [1, 1.2, 1], opacity: [0.25, 0.55, 0.25] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute h-24 w-24 rounded-full bg-arena/40 blur-xl"
        />
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
          className="h-16 w-16 rounded-full border-4 border-surface-2 border-t-arena border-r-azulgris"
        />
        <span className="absolute h-3 w-3 rounded-full bg-arena shadow-[0_0_10px_rgba(193,168,125,0.9)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="mt-6 max-w-sm space-y-2"
      >
        <h3 className="text-lg font-bold tracking-wide text-ink">{message}</h3>
        <p className="text-xs text-muted">{submessage}</p>
      </motion.div>
    </div>
  );
};
