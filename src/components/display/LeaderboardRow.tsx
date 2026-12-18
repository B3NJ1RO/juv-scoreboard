import React from 'react';
import { motion } from 'framer-motion';
import type { Group } from '@/types';

export interface LeaderboardRowProps {
  group: Group;
  rank: number;
  isTied?: boolean;
  maxScore: number;
}

export const LeaderboardRow: React.FC<LeaderboardRowProps> = ({
  group,
  rank,
  isTied = false,
  maxScore,
}) => {
  const percentage = maxScore > 0 ? Math.max(10, Math.min(100, Math.round((group.score / maxScore) * 100))) : 0;

  // Podium styles
  const podiumConfig = {
    1: {
      badge: '🥇 1°',
      border: 'border-amber-400/80 shadow-[0_0_20px_rgba(251,191,36,0.25)] bg-slate-900/90',
      rankText: 'text-amber-400 font-black',
      glow: 'from-amber-500/20 via-transparent to-transparent',
    },
    2: {
      badge: '🥈 2°',
      border: 'border-slate-300/80 shadow-[0_0_15px_rgba(226,232,240,0.2)] bg-slate-900/90',
      rankText: 'text-slate-200 font-extrabold',
      glow: 'from-slate-400/15 via-transparent to-transparent',
    },
    3: {
      badge: '🥉 3°',
      border: 'border-amber-700/80 shadow-[0_0_15px_rgba(180,83,9,0.2)] bg-slate-900/90',
      rankText: 'text-amber-600 font-extrabold',
      glow: 'from-amber-700/15 via-transparent to-transparent',
    },
  }[rank] || {
    badge: `${rank}°`,
    border: 'border-slate-800/80 bg-slate-900/60',
    rankText: 'text-slate-400 font-bold',
    glow: 'from-slate-800/10 via-transparent to-transparent',
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 350, damping: 25 }}
      className={`relative w-full rounded-2xl border p-4 sm:p-5 flex items-center justify-between gap-4 overflow-hidden backdrop-blur-md ${podiumConfig.border}`}
    >
      {/* Background gradient hint */}
      <div
        className={`absolute inset-0 bg-gradient-to-r ${podiumConfig.glow} pointer-events-none`}
      />

      {/* Group color left vertical accent indicator */}
      <div
        className="absolute left-0 top-0 bottom-0 w-2.5 sm:w-3"
        style={{ backgroundColor: group.color }}
      />

      {/* Left side: Rank & Group info */}
      <div className="flex items-center gap-4 sm:gap-6 pl-2 z-10 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`text-xl sm:text-2xl tracking-tight ${podiumConfig.rankText} min-w-[3.5rem]`}>
            {podiumConfig.badge}
          </span>
          {isTied && (
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-950 text-indigo-300 border border-indigo-700">
              Empate
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-4 h-4 sm:w-5 sm:h-5 rounded-full shrink-0 shadow-lg ring-2 ring-white/10"
            style={{ backgroundColor: group.color }}
          />
          <div className="min-w-0">
            <h3 className="text-lg sm:text-2xl font-black text-white tracking-wide truncate">
              {group.name}
            </h3>
            {/* Progress bar */}
            <div className="w-32 sm:w-48 h-1.5 bg-slate-800 rounded-full mt-1.5 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${percentage}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
                className="h-full rounded-full"
                style={{ backgroundColor: group.color }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right side: Points display */}
      <div className="flex items-baseline gap-1 z-10 shrink-0 text-right">
        <span className="text-2xl sm:text-4xl font-black tracking-tight text-white font-mono drop-shadow-md">
          {group.score}
        </span>
        <span className="text-xs sm:text-sm font-semibold text-slate-400 uppercase">
          pts
        </span>
      </div>
    </motion.div>
  );
};
