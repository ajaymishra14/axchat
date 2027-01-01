import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const variants = {
    primary:
      'bg-[var(--brand-fill)] text-white hover:bg-[var(--brand-fill-hover)] shadow-[var(--shadow-control)] disabled:opacity-60',
    secondary:
      'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-60',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] disabled:opacity-60',
    danger:
      'bg-[var(--danger)] text-white hover:opacity-90 shadow-sm disabled:opacity-60',
  };

  const sizes = {
    sm: 'h-8 px-3 text-xs rounded-[var(--radius-control)] gap-1.5',
    md: 'h-10 px-4 text-sm rounded-[var(--radius-control)] gap-2',
    lg: 'h-11 px-5 text-sm rounded-[var(--radius-control)] gap-2 font-semibold',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}
