import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { DisplayMovementItem } from '@/domain/display';
import { DISPLAY_OPERATION_LABELS } from '@/domain/display';
import { formatPoints, formatTimestamp } from '@/utils';

export interface DisplayMovementFeedProps {
  items: DisplayMovementItem[];
}

export const DisplayMovementFeed: React.FC<DisplayMovementFeedProps> = ({
  items,
}) => {
  return (
    <aside className="h-full min-h-0 min-w-0 rounded-[clamp(0.9rem,1.4vw,1.5rem)] border border-slate-800/80 bg-slate-950/70 p-[clamp(0.7rem,1.1vw,1.15rem)] flex flex-col overflow-hidden backdrop-blur-sm">
      <div className="shrink-0 flex items-center justify-between gap-2 pb-[clamp(0.45rem,0.8vh,0.75rem)] border-b border-slate-800/80">
        <div className="min-w-0">
          <h2 className="text-[clamp(0.8rem,1.05vw,1.1rem)] font-black text-white tracking-wide truncate">
            Movimientos recientes
          </h2>
          <p className="text-[clamp(0.5rem,0.65vw,0.68rem)] text-slate-400 truncate">
            Puntuación en tiempo real
          </p>
        </div>
        <span className="shrink-0 px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800 text-[clamp(0.5rem,0.65vw,0.65rem)] font-bold">
          {items.length}
        </span>
      </div>

      <div className="flex-1 min-h-0 mt-[clamp(0.45rem,0.8vh,0.7rem)] flex flex-col gap-[clamp(0.35rem,0.6vh,0.55rem)] overflow-hidden">
        {items.length === 0 ? (
          <div className="flex-1 min-h-0 flex items-center justify-center text-center px-3">
            <p className="text-[clamp(0.65rem,0.85vw,0.85rem)] text-slate-500">
              Aún no hay movimientos de puntuación.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((item) => {
              const isPositive = item.points > 0;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, x: 18, scale: 0.98 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -12, scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 27 }}
                  className="shrink-0 rounded-xl border border-slate-800/80 bg-slate-900/70 p-[clamp(0.45rem,0.75vw,0.7rem)] flex items-center gap-2.5 min-w-0"
                >
                  <span
                    className="shrink-0 w-2.5 h-2.5 rounded-full shadow-md"
                    style={{ backgroundColor: item.groupColor }}
                  />

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold text-white text-[clamp(0.66rem,0.88vw,0.88rem)]">
                      {item.groupName}
                    </p>
                    <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                      <p className="truncate text-[clamp(0.52rem,0.68vw,0.68rem)] text-slate-400">
                        {item.reason || 'Sin nota'}
                      </p>
                      {item.operationType === 'bulk' && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800 text-[clamp(0.42rem,0.55vw,0.55rem)] font-bold uppercase tracking-wider">
                          {DISPLAY_OPERATION_LABELS.bulk}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono font-black text-[clamp(0.65rem,0.9vw,0.9rem)] ${
                        isPositive
                          ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80'
                          : 'bg-rose-950/80 text-rose-300 border-rose-800/80'
                      }`}
                    >
                      {formatPoints(item.points)} pts
                    </span>
                    <p className="font-mono text-[clamp(0.46rem,0.6vw,0.6rem)] text-slate-500 mt-0.5">
                      {formatTimestamp(item.createdAt)}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </aside>
  );
};
