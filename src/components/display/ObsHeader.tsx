import React, { useState, useEffect } from 'react';

export interface ObsHeaderProps {
  title?: string;
  subtitle?: string;
}

export const ObsHeader: React.FC<ObsHeaderProps> = ({
  title = 'Cena de Gala Juvenil',
  subtitle = 'Marcador en Tiempo Real',
}) => {
  const [time, setTime] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="w-full flex items-center justify-between pb-6 border-b border-slate-900/80 mb-6">
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 p-0.5 shadow-lg shadow-indigo-500/20">
          <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center text-lg">
            🏆
          </div>
        </div>

        <div>
          <h1 className="text-xl sm:text-3xl font-black uppercase tracking-wider bg-gradient-to-r from-white via-indigo-100 to-indigo-300 bg-clip-text text-transparent">
            {title}
          </h1>
          <p className="text-xs sm:text-sm font-semibold tracking-wide text-slate-400">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/80 border border-slate-800 text-slate-300 text-xs font-mono">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)] animate-pulse" />
          <span>EN VIVO</span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-400">{time}</span>
        </div>
      </div>
    </header>
  );
};
