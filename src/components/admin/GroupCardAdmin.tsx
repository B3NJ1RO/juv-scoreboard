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
    <Card className="relative flex flex-col justify-between overflow-hidden border-line bg-surface/90 transition-all duration-200 hover:border-arena/50">
      <div
        className="absolute left-0 right-0 top-0 h-1.5"
        style={{ backgroundColor: group.color }}
      />

      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="h-4 w-4 shrink-0 rounded-full shadow-md"
              style={{ backgroundColor: group.color }}
            />
            <h4 className="truncate text-base font-bold text-ink">{group.name}</h4>
          </div>

          <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
            {group.is_active ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        <div className="my-3 flex items-baseline justify-between border-y border-line py-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted">
            Acumulado actual
          </span>
          <span className="font-mono text-3xl font-black tracking-tight text-ink">
            {group.score}
            <span className="ml-1 text-xs font-normal text-muted">pts</span>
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
              className="min-h-11 cursor-pointer rounded-lg border border-salvia/50 bg-salvia/15 px-2 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-salvia/30 disabled:cursor-not-allowed disabled:opacity-40"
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
              className="min-h-11 cursor-pointer rounded-lg border border-terracota/50 bg-terracota/15 px-2 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-terracota/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              -{points}
            </motion.button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onCustomAction?.(group)}
          disabled={actionsDisabled}
          className="mt-2 min-h-11 w-full cursor-pointer rounded-md py-1 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-azulgris disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPending ? 'Guardando movimiento...' : '± Puntos personalizados...'}
        </button>
      </div>
    </Card>
  );
};
