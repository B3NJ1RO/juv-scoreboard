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
    ? 'bg-salvia/20 text-salvia border-salvia/50'
    : isNeutral
    ? 'bg-surface-2 text-muted border-line'
    : 'bg-terracota/20 text-terracota border-terracota/50';

  return (
    <span
      className={`inline-flex items-center rounded-lg border font-mono tracking-tight ${sizeStyles[size]} ${colorStyles} ${className}`}
    >
      {formatPoints(delta)} pts
    </span>
  );
};
