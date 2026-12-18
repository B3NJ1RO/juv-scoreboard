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
  accentColor = '#6366f1',
}) => {
  return (
    <Card className="relative overflow-hidden transition-all duration-200 hover:border-slate-700 hover:shadow-indigo-950/20">
      {/* Accent glow corner */}
      <div
        className="absolute top-0 right-0 w-24 h-24 rounded-full blur-2xl opacity-15 pointer-events-none"
        style={{ backgroundColor: accentColor }}
      />

      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center text-lg"
          style={{ backgroundColor: `${accentColor}20`, color: accentColor }}
        >
          {icon}
        </div>
      </div>

      <div className="mt-4">
        <span className="text-3xl font-black tracking-tight text-white">{value}</span>
        {subtext && (
          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 font-medium">
            {subtext}
          </p>
        )}
      </div>
    </Card>
  );
};
