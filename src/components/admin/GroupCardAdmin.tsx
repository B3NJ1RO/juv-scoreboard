import React from 'react';
import { motion } from 'framer-motion';
import type { Group } from '@/types';
import { QUICK_POINTS } from '@/utils';
import { Card } from '@/components/common/Card';

export interface GroupCardAdminProps {
  group: Group;
  rank: number;
  onQuickAction?: (groupId: string, delta: number) => void;
  onCustomAction?: (group: Group) => void;
}

export const GroupCardAdmin: React.FC<GroupCardAdminProps> = ({
  group,
  rank,
  onQuickAction,
  onCustomAction,
}) => {
  return (
    <Card className="relative overflow-hidden transition-all duration-200 hover:border-slate-700 bg-slate-900/90 flex flex-col justify-between">
      {/* Group colored top strip */}
      <div
        className="absolute top-0 left-0 right-0 h-1.5"
        style={{ backgroundColor: group.color }}
      />

      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-4 h-4 rounded-full shrink-0 shadow-md"
              style={{ backgroundColor: group.color }}
            />
            <h4 className="font-bold text-white text-base truncate">{group.name}</h4>
          </div>

          <span className="shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700">
            #{rank}
          </span>
        </div>

        {/* Score display */}
        <div className="py-2 flex items-baseline justify-between border-y border-slate-800/80 my-3">
          <span className="text-xs text-slate-400 font-medium uppercase tracking-wider">
            Puntuación
          </span>
          <span className="text-3xl font-black tracking-tight text-white font-mono">
            {group.score}
            <span className="text-xs text-slate-400 font-normal ml-1">pts</span>
          </span>
        </div>
      </div>

      {/* Point buttons */}
      <div className="space-y-2 pt-1">
        {/* Positive actions */}
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`add-${points}`}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => onQuickAction?.(group.id, points)}
              className="py-1.5 px-2 rounded-lg text-xs font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 hover:bg-emerald-900 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-0.5"
            >
              +{points}
            </motion.button>
          ))}
        </div>

        {/* Negative actions */}
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`sub-${points}`}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => onQuickAction?.(group.id, -points)}
              className="py-1 px-2 rounded-lg text-xs font-semibold bg-rose-950/50 text-rose-300 border border-rose-900/50 hover:bg-rose-900 hover:text-white transition-colors cursor-pointer flex items-center justify-center gap-0.5"
            >
              -{points}
            </motion.button>
          ))}
        </div>

        {/* Custom points button */}
        <button
          onClick={() => onCustomAction?.(group)}
          className="w-full mt-2 py-1 text-xs text-slate-400 hover:text-indigo-300 hover:bg-slate-800/80 rounded-md transition-colors cursor-pointer font-medium"
        >
          &plusmn; Puntos personalizados...
        </button>
      </div>
    </Card>
  );
};
