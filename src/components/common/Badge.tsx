import React from 'react';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  className = '',
}) => {
  const variants = {
    default: 'bg-surface-2 text-muted border-line',
    success: 'bg-salvia/15 text-salvia border-salvia/45',
    warning: 'bg-arena/15 text-arena border-arena/45',
    danger: 'bg-terracota/15 text-terracota border-terracota/50',
    info: 'bg-azulgris/15 text-azulgris border-azulgris/45',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
};
