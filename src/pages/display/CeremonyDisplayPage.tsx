import React from 'react';
import { motion } from 'framer-motion';

export const CeremonyDisplayPage: React.FC = () => {
  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center justify-center text-center space-y-6">
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6 }}
        className="space-y-4"
      >
        <span className="inline-block px-4 py-1.5 rounded-full text-xs font-bold tracking-widest uppercase bg-amber-950 border border-amber-700 text-amber-300">
          Modo Ceremonia de Premiación
        </span>
        <h2 className="text-4xl sm:text-6xl font-black tracking-tight text-white">
          Gran Final &amp; Podio
        </h2>
        <p className="text-slate-400 max-w-lg mx-auto text-base">
          Módulo de revelación progresiva de lugares con soporte para empates y continuación de puntuación post-publicación.
        </p>
      </motion.div>

      <div className="w-full max-w-2xl p-10 border border-amber-900/40 rounded-2xl bg-amber-950/10 backdrop-blur-md">
        <p className="text-sm text-amber-200/80">
          Listo para orquestación de revelación por etapas y efectos visuales de premiación.
        </p>
      </div>
    </div>
  );
};
