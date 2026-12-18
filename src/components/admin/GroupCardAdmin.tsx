import React from 'react';
import { motion } from 'framer-motion';
import type { GroupRow } from '@/types/database';
import { QUICK_POINTS } from '@/utils';
import { Card } from '@/components/common/Card';

export interface GroupCardAdminProps {
  group: GroupRow;
  canScore: boolean;
  isPending?: boolean;
  onQuickAction?: (groupId: string, delta: number) => void;
  onCustomAction?: (group: GroupRow) => void;
}

export const GroupCardAdmin: React.FC<GroupCardAdminProps> = ({
  group,
  canScore,
  isPending = false,
  onQuickAction,
  onCustomAction,
}) => {
  const actionsDisabled = !canScore || isPending || !group.is_active;

  return (
    <Card className="relative overflow-hidden transition-all duration-200 hover:border-slate-700 bg-slate-900/90 flex flex-col justify-between">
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

          <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
            {group.is_active ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        <div className="py-2 flex items-baseline justify-between border-y border-slate-800/80 my-3">
          <span className="text-xs text-slate-400 font-medium uppercase tracking-wider">
            Acumulado actual
          </span>
          <span className="text-3xl font-black tracking-tight text-white font-mono">
            {group.score}
            <span className="text-xs text-slate-400 font-normal ml-1">pts</span>
          </span>
        </div>
      </div>

      <div className="space-y-2 pt-1">
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`add-${points}`}
              whileHover={actionsDisabled ? undefined : { scale: 1.04 }}
              whileTap={actionsDisabled ? undefined : { scale: 0.94 }}
              onClick={() => onQuickAction?.(group.id, points)}
              disabled={actionsDisabled}
              className="py-1.5 px-2 rounded-lg text-xs font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 hover:bg-emerald-900 hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              +{points}
            </motion.button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_POINTS.map((points) => (
            <motion.button
              key={`sub-${points}`}
              whileHover={actionsDisabled ? undefined : { scale: 1.04 }}
              whileTap={actionsDisabled ? undefined : { scale: 0.94 }}
              onClick={() => onQuickAction?.(group.id, -points)}
              disabled={actionsDisabled}
              className="py-1.5 px-2 rounded-lg text-xs font-semibold bg-rose-950/50 text-rose-300 border border-rose-900/50 hover:bg-rose-900 hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              -{points}
            </motion.button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onCustomAction?.(group)}
          disabled={actionsDisabled}
          className="w-full mt-2 py-1 text-xs text-slate-400 hover:text-indigo-300 hover:bg-slate-800/80 rounded-md transition-colors cursor-pointer font-medium disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isPending ? 'Guardando movimiento...' : '± Puntos personalizados...'}
        </button>
      </div>
    </Card>
  );
};
