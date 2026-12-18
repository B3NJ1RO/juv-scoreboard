import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`rounded-xl border border-slate-800 bg-slate-900/70 backdrop-blur-sm p-5 text-slate-100 shadow-lg ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
