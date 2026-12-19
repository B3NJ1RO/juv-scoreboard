import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`rounded-2xl border border-line bg-surface/95 backdrop-blur-sm p-4 sm:p-5 text-ink shadow-lg ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
