import React from 'react';
import { motion } from 'framer-motion';
import { MOCK_GROUPS } from '@/utils';
import { ObsHeader, DisplayTicker } from '@/components/display';

export const CeremonyDisplayPage: React.FC = () => {
  const sorted = [...MOCK_GROUPS].sort((a, b) => b.score - a.score);
  const first = sorted[0];
  const second = sorted[1];
  const third = sorted[2];

  return (
    <div className="w-full flex flex-col justify-between min-h-[calc(100vh-4rem)]">
      <ObsHeader
        title="Ceremonia de Premiación"
        subtitle="Gran Gala Juvenil &bull; Cuadro de Honor"
      />

      {/* Podium Showcase */}
      <div className="my-auto py-8 flex flex-col items-center justify-center">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="text-center mb-8"
        >
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest bg-amber-950 text-amber-300 border border-amber-700/60">
            Podio Oficial
          </span>
          <h2 className="text-3xl sm:text-5xl font-black text-white mt-2">
            Campeones del Evento
          </h2>
        </motion.div>

        {/* 3 Step Podium */}
        <div className="grid grid-cols-3 gap-3 sm:gap-6 items-end max-w-4xl w-full">
          {/* 2nd Place */}
          {second && (
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.6 }}
              className="flex flex-col items-center"
            >
              <div className="text-3xl sm:text-5xl mb-2">🥈</div>
              <div className="p-4 rounded-2xl border border-slate-300/60 bg-slate-900/90 w-full text-center shadow-xl">
                <span
                  className="w-3.5 h-3.5 rounded-full inline-block mb-1 shadow-md"
                  style={{ backgroundColor: second.color }}
                />
                <h4 className="font-bold text-sm sm:text-lg text-white truncate">
                  {second.name}
                </h4>
                <p className="font-mono text-base sm:text-2xl font-black text-slate-300 mt-1">
                  {second.score} pts
                </p>
                <span className="text-[10px] sm:text-xs font-semibold text-slate-400">
                  2° Lugar (Empate)
                </span>
              </div>
              <div className="w-full h-24 bg-gradient-to-t from-slate-800 to-slate-900 rounded-b-xl border-x border-b border-slate-700 flex items-center justify-center text-xl font-black text-slate-400">
                2
              </div>
            </motion.div>
          )}

          {/* 1st Place (Center, Tallest) */}
          {first && (
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.6 }}
              className="flex flex-col items-center"
            >
              <div className="text-5xl sm:text-7xl mb-2 animate-bounce">👑</div>
              <div className="p-5 sm:p-6 rounded-2xl border-2 border-amber-400 bg-slate-900/95 w-full text-center shadow-[0_0_30px_rgba(251,191,36,0.3)]">
                <span
                  className="w-4 h-4 rounded-full inline-block mb-1 shadow-md"
                  style={{ backgroundColor: first.color }}
                />
                <h3 className="font-black text-base sm:text-2xl text-amber-300 truncate">
                  {first.name}
                </h3>
                <p className="font-mono text-xl sm:text-4xl font-black text-white mt-1">
                  {first.score} pts
                </p>
                <span className="text-xs sm:text-sm font-bold text-amber-400 uppercase tracking-wider">
                  ¡Gran Campeón!
                </span>
              </div>
              <div className="w-full h-36 bg-gradient-to-t from-amber-950/80 to-slate-900 rounded-b-xl border-x border-b border-amber-600/60 flex items-center justify-center text-3xl font-black text-amber-400">
                1
              </div>
            </motion.div>
          )}

          {/* 3rd Place */}
          {third && (
            <motion.div
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1, duration: 0.6 }}
              className="flex flex-col items-center"
            >
              <div className="text-3xl sm:text-5xl mb-2">🥉</div>
              <div className="p-4 rounded-2xl border border-amber-700/60 bg-slate-900/90 w-full text-center shadow-xl">
                <span
                  className="w-3.5 h-3.5 rounded-full inline-block mb-1 shadow-md"
                  style={{ backgroundColor: third.color }}
                />
                <h4 className="font-bold text-sm sm:text-lg text-white truncate">
                  {third.name}
                </h4>
                <p className="font-mono text-base sm:text-2xl font-black text-amber-500 mt-1">
                  {third.score} pts
                </p>
                <span className="text-[10px] sm:text-xs font-semibold text-slate-400">
                  2° Lugar (Empate)
                </span>
              </div>
              <div className="w-full h-16 bg-gradient-to-t from-amber-950/40 to-slate-900 rounded-b-xl border-x border-b border-amber-900/40 flex items-center justify-center text-xl font-black text-amber-600">
                3
              </div>
            </motion.div>
          )}
        </div>
      </div>

      <DisplayTicker message="🏆 Ceremonia Oficial de Premiación &bull; Continuando puntuación post-publicación permitida." />
    </div>
  );
};
