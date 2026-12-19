import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { DisplayGroupBars } from '@/domain/display';
import { getGroupInitials } from '@/domain/display';

export interface DisplayGroupBarsListProps {
  items: DisplayGroupBars[];
}

/**
 * Lista vertical estática de grupos (orden display_order) con franjas de
 * movimientos de la ronda vigente. Sin cifras ni deltas numéricos visibles:
 * el ancho de cada segmento es proporcional al valor absoluto de sus puntos.
 */
export const DisplayGroupBarsList: React.FC<DisplayGroupBarsListProps> = ({
  items,
}) => {
  return (
    <ol
      aria-label="Grupos en competencia"
      className="flex h-full min-h-0 w-full flex-col gap-[clamp(0.4rem,1vh,0.85rem)] overflow-y-auto overflow-x-hidden pr-1"
    >
      {items.map(({ group, segments }) => (
        <motion.li
          layout
          key={group.id}
          aria-label={`Movimientos de ${group.name}`}
          className="relative flex min-h-[clamp(3.25rem,10vh,6.5rem)] flex-1 items-center gap-[clamp(0.55rem,1.2vw,1.2rem)] overflow-hidden rounded-2xl border border-line bg-surface/90 px-[clamp(0.55rem,1.1vw,1.1rem)] py-[clamp(0.4rem,0.9vh,0.8rem)] shadow-lg"
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-[clamp(0.3rem,0.55vw,0.55rem)]"
            style={{ backgroundColor: group.color }}
          />

          <div className="flex min-w-0 shrink-0 items-center gap-[clamp(0.45rem,0.85vw,0.9rem)] sm:w-[clamp(12rem,28vw,26rem)]">
            <span
              aria-hidden="true"
              className="flex h-[clamp(2.1rem,4.2vh,3.2rem)] w-[clamp(2.1rem,4.2vh,3.2rem)] shrink-0 items-center justify-center rounded-xl text-[clamp(0.72rem,1.15vw,1.25rem)] font-black text-bg shadow-md"
              style={{ backgroundColor: group.color }}
            >
              {getGroupInitials(group.name)}
            </span>
            <h2
              className="min-w-0 truncate text-[clamp(0.85rem,1.45vw,1.75rem)] font-black leading-tight tracking-tight text-ink"
              title={group.name}
            >
              {group.name}
            </h2>
          </div>

          <div
            aria-hidden="true"
            className="relative flex h-[clamp(1.55rem,4.2vh,3.25rem)] min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-surface-2"
          >
            {segments.length === 0 ? (
              <div
                className="h-full w-full"
                style={{
                  background:
                    'repeating-linear-gradient(135deg, transparent 0 10px, rgba(183,191,189,0.08) 10px 20px)',
                }}
              />
            ) : (
              <div className="flex h-full w-full min-w-0">
                <AnimatePresence initial={false}>
                  {segments.map((segment) => (
                    <motion.span
                      key={segment.id}
                      initial={{ width: 0, opacity: 0 }}
                      animate={{ width: `${segment.width}%`, opacity: 1 }}
                      exit={{ width: 0, opacity: 0 }}
                      transition={{
                        width: { type: 'spring', stiffness: 170, damping: 26 },
                        opacity: { duration: 0.24 },
                      }}
                      className={`block h-full shrink-0 ${
                        segment.tone === 'positive'
                          ? 'bg-salvia'
                          : 'bg-terracota'
                      }`}
                    />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </motion.li>
      ))}
    </ol>
  );
};
