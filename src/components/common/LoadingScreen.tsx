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
    <div className="min-h-[400px] w-full flex flex-col items-center justify-center p-8 text-center select-none">
      <div className="relative flex items-center justify-center">
        {/* Glowing background ring */}
        <motion.div
          animate={{
            scale: [1, 1.25, 1],
            opacity: [0.3, 0.7, 0.3],
          }}
          transition={{
            duration: 2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 blur-xl opacity-50"
        />

        {/* Outer rotating ring */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
          className="w-16 h-16 rounded-full border-4 border-slate-800 border-t-indigo-500 border-r-pink-500"
        />

        {/* Center glowing dot */}
        <span className="absolute w-3 h-3 rounded-full bg-indigo-400 shadow-[0_0_10px_rgba(99,102,241,1)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="mt-6 space-y-2 max-w-sm"
      >
        <h3 className="text-lg font-bold text-white tracking-wide">{message}</h3>
        <p className="text-xs text-slate-400">{submessage}</p>
      </motion.div>
    </div>
  );
};
