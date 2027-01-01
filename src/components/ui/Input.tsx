import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, leftIcon, rightSlot, className, id, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? `ax-input-${generatedId}`;
  const messageId = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  const describedBy = [rest['aria-describedby'], messageId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-[var(--text-secondary)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 text-[var(--text-muted)]">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'h-10 w-full rounded-[var(--radius-control)] border bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-standard)] focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60',
            leftIcon ? 'pl-9' : 'pl-3.5',
            rightSlot ? 'pr-10' : 'pr-3.5',
            error
              ? 'border-[var(--danger)] focus:ring-[var(--danger)]'
              : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:ring-[var(--brand)]',
            className,
          )}
          {...rest}
          aria-invalid={error ? true : rest['aria-invalid']}
          aria-describedby={describedBy}
        />
        {rightSlot && <span className="absolute right-2.5 flex items-center">{rightSlot}</span>}
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="text-xs text-[var(--danger)]">{error}</p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
});
