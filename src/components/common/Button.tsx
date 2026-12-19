import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled,
  type = 'button',
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-arena/70 focus:ring-offset-2 focus:ring-offset-bg disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer select-none';

  const variants = {
    primary: 'bg-arena text-bg hover:bg-arena/90 shadow-sm',
    secondary: 'bg-surface-2 text-ink hover:bg-line border border-line',
    danger: 'bg-terracota text-ink hover:bg-terracota/90 shadow-sm',
    outline: 'border border-line text-ink hover:bg-surface-2',
    ghost: 'text-muted hover:text-ink hover:bg-surface-2',
  };

  const sizes = {
    sm: 'text-xs px-3 py-2 min-h-11',
    md: 'text-sm px-4 py-2.5 min-h-11',
    lg: 'text-base px-6 py-3 min-h-12',
  };

  return (
    <button
      type={type}
      className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  );
};
