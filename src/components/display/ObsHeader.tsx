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
    container: 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300',
    dot: 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]',
    pulse: true,
  },
  warning: {
    container: 'bg-amber-950/70 border-amber-700/60 text-amber-300',
    dot: 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.9)]',
    pulse: true,
  },
  danger: {
    container: 'bg-rose-950/70 border-rose-700/60 text-rose-300',
    dot: 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)]',
    pulse: false,
  },
  demo: {
    container: 'bg-indigo-950/70 border-indigo-700/60 text-indigo-300',
    dot: 'bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.9)]',
    pulse: false,
  },
};

export const ObsHeader: React.FC<ObsHeaderProps> = ({
  title = 'Cena de Gala Juvenil',
  subtitle = 'Proyección en vivo',
  connectionLabel = 'En vivo',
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
    <header className="w-full shrink-0 flex items-center justify-between gap-4 pb-[clamp(0.55rem,1vh,1rem)] border-b border-slate-800/80">
      <div className="flex items-center gap-3 min-w-0">
        <div className="shrink-0 w-[clamp(2.4rem,3.3vw,3.75rem)] h-[clamp(2.4rem,3.3vw,3.75rem)] rounded-[clamp(0.7rem,1vw,1.15rem)] bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 p-0.5 shadow-lg shadow-indigo-500/20">
          <div className="w-full h-full bg-slate-950 rounded-[calc(clamp(0.7rem,1vw,1.15rem)-3px)] flex items-center justify-center text-[clamp(1rem,1.6vw,1.8rem)]">
            🏆
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="truncate text-[clamp(1.15rem,2.1vw,2.35rem)] font-black uppercase tracking-wider bg-gradient-to-r from-white via-indigo-100 to-indigo-300 bg-clip-text text-transparent leading-tight">
            {title}
          </h1>
          <p className="truncate text-[clamp(0.6rem,0.82vw,0.9rem)] font-semibold tracking-wide text-slate-400">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-2 sm:gap-3">
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2 px-[clamp(0.65rem,1vw,1rem)] py-[clamp(0.3rem,0.55vh,0.5rem)] rounded-full border text-[clamp(0.58rem,0.78vw,0.82rem)] font-bold ${connectionStyle.container}`}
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

        <div className="flex items-center gap-2 px-[clamp(0.65rem,1vw,1rem)] py-[clamp(0.3rem,0.55vh,0.5rem)] rounded-full bg-slate-900/80 border border-slate-800 text-slate-300 text-[clamp(0.58rem,0.78vw,0.82rem)] font-mono">
          <span className="tabular-nums whitespace-nowrap">{time}</span>
        </div>
      </div>
    </header>
  );
};
