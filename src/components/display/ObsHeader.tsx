import React, { useEffect, useState } from 'react';
import type { DisplayConnectionTone } from '@/domain/display';

export interface ObsHeaderProps {
  title?: string;
  subtitle?: string;
  connectionLabel?: string;
  connectionTone?: DisplayConnectionTone;
}

const CONNECTION_STYLES: Record<
  DisplayConnectionTone,
  { container: string; dot: string; pulse: boolean }
> = {
  live: {
    container: 'bg-salvia/15 border-salvia/50 text-salvia',
    dot: 'bg-salvia shadow-[0_0_10px_rgba(148,149,135,0.95)]',
    pulse: true,
  },
  warning: {
    container: 'bg-arena/15 border-arena/50 text-arena',
    dot: 'bg-arena shadow-[0_0_10px_rgba(193,168,125,0.9)]',
    pulse: true,
  },
  danger: {
    container: 'bg-terracota/15 border-terracota/50 text-terracota',
    dot: 'bg-terracota shadow-[0_0_10px_rgba(184,102,90,0.9)]',
    pulse: false,
  },
  demo: {
    container: 'bg-azulgris/15 border-azulgris/50 text-azulgris',
    dot: 'bg-azulgris shadow-[0_0_10px_rgba(115,144,153,0.9)]',
    pulse: false,
  },
};

export const ObsHeader: React.FC<ObsHeaderProps> = ({
  title = 'Cena de Gala Juvenil',
  subtitle = 'Proyección en vivo',
  connectionLabel = 'EN VIVO',
  connectionTone = 'live',
}) => {
  const [time, setTime] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateTime();
    const interval = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const connectionStyle = CONNECTION_STYLES[connectionTone];

  return (
    <header className="w-full shrink-0 flex items-center justify-between gap-3 sm:gap-4 pb-[clamp(0.45rem,0.9vh,0.85rem)] border-b border-line/80">
      <div className="flex items-center gap-3 min-w-0">
        <div className="shrink-0 w-[clamp(2.2rem,3vw,3.5rem)] h-[clamp(2.2rem,3vw,3.5rem)] rounded-[clamp(0.65rem,0.9vw,1.1rem)] bg-arena p-0.5 shadow-lg shadow-arena/20">
          <div className="w-full h-full bg-bg rounded-[calc(clamp(0.65rem,0.9vw,1.1rem)-3px)] flex items-center justify-center text-[clamp(0.95rem,1.5vw,1.65rem)]">
            🏆
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="truncate text-[clamp(1rem,1.9vw,2.15rem)] font-black uppercase tracking-wider text-ink leading-tight">
            {title}
          </h1>
          <p className="truncate text-[clamp(0.58rem,0.78vw,0.85rem)] font-semibold tracking-wide text-muted">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-2 sm:gap-3">
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2 px-[clamp(0.6rem,0.95vw,0.95rem)] py-[clamp(0.28rem,0.5vh,0.45rem)] rounded-full border text-[clamp(0.56rem,0.75vw,0.8rem)] font-bold uppercase tracking-wider ${connectionStyle.container}`}
        >
          <span className="relative flex w-2 h-2">
            {connectionStyle.pulse && (
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-70 animate-ping ${connectionStyle.dot}`}
              />
            )}
            <span
              className={`relative inline-flex rounded-full w-2 h-2 ${connectionStyle.dot}`}
            />
          </span>
          <span className="whitespace-nowrap">{connectionLabel}</span>
        </div>

        <div className="flex items-center gap-2 px-[clamp(0.6rem,0.95vw,0.95rem)] py-[clamp(0.28rem,0.5vh,0.45rem)] rounded-full bg-surface/85 border border-line text-muted text-[clamp(0.56rem,0.75vw,0.8rem)] font-mono">
          <span className="tabular-nums whitespace-nowrap">{time}</span>
        </div>
      </div>
    </header>
  );
};
