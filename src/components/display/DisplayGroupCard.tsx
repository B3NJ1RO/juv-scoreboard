import React from 'react';
import { motion } from 'framer-motion';
import type { GroupRow } from '@/types/database';
import type { DisplayMovementItem } from '@/domain/display';
import { getGroupInitials } from '@/domain/display';
import { formatPoints, formatTimestamp } from '@/utils';

export interface DisplayGroupCardProps {
  group: GroupRow;
  latestMovement?: DisplayMovementItem;
}

export const DisplayGroupCard: React.FC<DisplayGroupCardProps> = ({
  group,
  latestMovement,
}) => {
  const isPositive = (latestMovement?.points ?? 0) > 0;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      className="relative h-full min-h-0 min-w-0 overflow-hidden rounded-[clamp(0.9rem,1.5vw,1.6rem)] border-2 p-[clamp(0.7rem,1.35vw,1.35rem)] flex flex-col justify-between"
      style={{
        borderColor: `${group.color}88`,
        background: `radial-gradient(circle at 85% 12%, ${group.color}38, transparent 54%), linear-gradient(145deg, rgba(15,23,42,0.96), rgba(2,6,23,0.98))`,
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-[clamp(0.2rem,0.35vw,0.35rem)]"
        style={{ backgroundColor: group.color }}
      />
      <div
        className="pointer-events-none absolute -right-12 -bottom-14 w-36 h-36 rounded-full blur-3xl opacity-25"
        style={{ backgroundColor: group.color }}
      />

      <div className="relative z-10 flex items-center gap-2.5 min-w-0">
        <div
          className="shrink-0 w-[clamp(2.25rem,3.4vw,3.8rem)] h-[clamp(2.25rem,3.4vw,3.8rem)] rounded-[clamp(0.65rem,1vw,1.1rem)] flex items-center justify-center font-black text-slate-950 text-[clamp(0.82rem,1.3vw,1.55rem)] shadow-lg"
          style={{ backgroundColor: group.color }}
        >
          {getGroupInitials(group.name)}
        </div>
        <div className="min-w-0">
          <p className="text-[clamp(0.46rem,0.6vw,0.65rem)] uppercase tracking-[0.2em] font-bold text-slate-400">
            Grupo
          </p>
          <h3 className="line-clamp-2 font-black leading-tight text-white text-[clamp(0.9rem,1.55vw,1.9rem)]">
            {group.name}
          </h3>
        </div>
      </div>

      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-1.5 text-center py-1">
        {latestMovement ? (
          <>
            <span
              className={`font-mono font-black leading-none text-[clamp(2rem,4.2vw,4.5rem)] ${
                isPositive ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {formatPoints(latestMovement.points)}
            </span>
            <span className="text-[clamp(0.48rem,0.65vw,0.7rem)] uppercase tracking-[0.18em] text-slate-400 font-bold">
              Último movimiento
            </span>
          </>
        ) : (
          <>
            <span
              className="w-[clamp(2.5rem,4.2vw,4.75rem)] h-[clamp(2.5rem,4.2vw,4.75rem)] rounded-full border-4 opacity-70"
              style={{
                borderColor: `${group.color}AA`,
                backgroundColor: `${group.color}18`,
              }}
            />
            <span className="text-[clamp(0.48rem,0.65vw,0.7rem)] uppercase tracking-[0.18em] text-slate-500 font-bold">
              En competencia
            </span>
          </>
        )}
      </div>

      <div className="relative z-10 flex items-end justify-between gap-2 min-w-0 border-t border-white/5 pt-[clamp(0.4rem,0.75vh,0.65rem)]">
        {latestMovement ? (
          <>
            <p className="min-w-0 truncate text-[clamp(0.58rem,0.8vw,0.82rem)] text-slate-300">
              {latestMovement.reason || 'Sin nota'}
            </p>
            <p className="shrink-0 font-mono text-[clamp(0.52rem,0.7vw,0.72rem)] text-slate-500">
              {formatTimestamp(latestMovement.createdAt)}
            </p>
          </>
        ) : (
          <p className="text-[clamp(0.58rem,0.8vw,0.82rem)] text-slate-500 italic">
            Esperando puntos…
          </p>
        )}
      </div>
    </motion.article>
  );
};
