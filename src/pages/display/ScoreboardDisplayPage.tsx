import React from 'react';
import { motion } from 'framer-motion';

export const ScoreboardDisplayPage: React.FC = () => {
  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col items-center justify-center text-center space-y-6">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="space-y-4"
      >
        <span className="inline-block px-4 py-1.5 rounded-full text-xs font-bold tracking-widest uppercase bg-indigo-950 border border-indigo-700 text-indigo-300">
          Proyección en Directo &bull; Vista de Sala
        </span>
        <h2 className="text-4xl sm:text-5xl font-black tracking-tight text-white">
          Tabla de Posiciones
        </h2>
        <p className="text-slate-400 max-w-xl mx-auto text-base">
          Esta vista está optimizada para proyectores de alto brillo y pantallas gigantes. Soporta empates dinámicos con posiciones compartidas y transiciones animadas.
        </p>
      </motion.div>

      <div className="w-full max-w-2xl p-10 border border-slate-800 rounded-2xl bg-slate-900/40 backdrop-blur-md">
        <div className="flex items-center justify-center gap-3 text-slate-400 text-sm">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
          <span>Esperando datos del marcador (Etapa 1 &bull; Andamiaje completo)</span>
        </div>
      </div>
    </div>
  );
};
