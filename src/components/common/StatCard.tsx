import React from 'react';
import { Card } from './Card';

export interface StatCardProps {
  title: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accentColor?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtext,
  icon,
  accentColor = '#C1A87D',
}) => {
  return (
    <Card className="relative overflow-hidden transition-all duration-200 hover:border-arena/50">
      <div
        className="pointer-events-none absolute -right-4 -top-4 h-24 w-24 rounded-full blur-2xl opacity-20"
        style={{ backgroundColor: accentColor }}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-muted">
          {title}
        </span>
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg"
          style={{ backgroundColor: `${accentColor}25`, color: accentColor }}
        >
          {icon}
        </div>
      </div>

      <div className="mt-3">
        <span className="text-2xl sm:text-3xl font-black tracking-tight text-ink">{value}</span>
        {subtext && (
          <p className="mt-1 flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-muted">
            {subtext}
          </p>
        )}
      </div>
    </Card>
  );
};
