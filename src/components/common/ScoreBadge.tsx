import React from 'react';
import { formatPoints } from '@/utils';

export interface ScoreBadgeProps {
  delta: number;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const ScoreBadge: React.FC<ScoreBadgeProps> = ({
  delta,
  className = '',
  size = 'md',
}) => {
  const isPositive = delta > 0;
  const isNeutral = delta === 0;

  const sizeStyles = {
    sm: 'text-xs px-2 py-0.5',
    md: 'text-sm px-2.5 py-1 font-bold',
    lg: 'text-base px-3.5 py-1.5 font-extrabold',
  };

  const colorStyles = isPositive
    ? 'bg-emerald-950/80 text-emerald-400 border-emerald-800/80 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
    : isNeutral
    ? 'bg-slate-800 text-slate-300 border-slate-700'
    : 'bg-rose-950/80 text-rose-400 border-rose-800/80 shadow-[0_0_10px_rgba(244,63,94,0.2)]';

  return (
    <span
      className={`inline-flex items-center rounded-lg border font-mono tracking-tight ${sizeStyles[size]} ${colorStyles} ${className}`}
    >
      {formatPoints(delta)} pts
    </span>
  );
};
