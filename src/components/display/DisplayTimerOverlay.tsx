import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  getDisplayTimerText,
  isDisplayTimerVisible,
  type DisplayTimerSnapshot,
} from '@/domain/display';

export interface DisplayTimerOverlayProps {
  snapshot: DisplayTimerSnapshot;
}

/**
 * Contador grande superpuesto a la proyección. El estado proviene del
 * servidor/estado compartido; el +30 s produce una animación visible.
 */
export const DisplayTimerOverlay: React.FC<DisplayTimerOverlayProps> = ({
  snapshot,
}) => {
  const [flash, setFlash] = useState(false);
  const previousSequence = useRef(snapshot.sequence);
  const flashTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (snapshot.sequence !== previousSequence.current) {
      previousSequence.current = snapshot.sequence;
      if (snapshot.lastAction === 'add_30') {
        setFlash(true);
        if (flashTimerRef.current) {
          window.clearTimeout(flashTimerRef.current);
        }
        flashTimerRef.current = window.setTimeout(() => {
          setFlash(false);
        }, 900);
      }
    }
  }, [snapshot.sequence, snapshot.lastAction]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  if (!isDisplayTimerVisible(snapshot)) return null;

  const text = getDisplayTimerText(snapshot);
  const isExpired = snapshot.status === 'expired';
  const isPaused = snapshot.status === 'paused';

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[clamp(4.4rem,11vh,7.5rem)] z-40 flex justify-center px-3">
      <motion.div
        role="timer"
        aria-live="polite"
        aria-label={
          isExpired
            ? 'Tiempo agotado'
            : isPaused
              ? 'Contador en pausa'
              : 'Contador en marcha'
        }
        animate={flash ? { scale: [1, 1.14, 1] } : { scale: 1 }}
        transition={{ duration: 0.65, ease: 'easeOut' }}
        className={`relative overflow-hidden rounded-[clamp(1rem,2.4vw,2.25rem)] border-2 px-[clamp(1.1rem,3vw,3.25rem)] py-[clamp(0.45rem,1.5vh,1.2rem)] shadow-2xl backdrop-blur-md ${
          isExpired
            ? 'border-terracota/70 bg-bg/90 shadow-terracota/30'
            : isPaused
              ? 'border-azulgris/70 bg-bg/90 shadow-azulgris/30'
              : 'border-arena/70 bg-bg/90 shadow-arena/35'
        }`}
      >
        {flash && (
          <motion.span
            aria-hidden="true"
            initial={{ opacity: 0.85, scale: 0.85 }}
            animate={{ opacity: 0, scale: 1.35 }}
            transition={{ duration: 0.85, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 rounded-[inherit] border-4 border-salvia"
          />
        )}

        <span
          className={`relative block whitespace-nowrap font-mono font-black leading-none tracking-tight ${
            isExpired
              ? 'text-[clamp(1.75rem,5.2vw,4.25rem)] text-terracota'
              : 'text-[clamp(3rem,11vw,10rem)] tabular-nums text-arena'
          }`}
        >
          {text}
        </span>

        {isPaused && !isExpired && (
          <span className="relative mt-1 block text-center text-[clamp(0.55rem,0.9vw,0.85rem)] font-bold uppercase tracking-[0.3em] text-azulgris">
            En pausa
          </span>
        )}
      </motion.div>
    </div>
  );
};
