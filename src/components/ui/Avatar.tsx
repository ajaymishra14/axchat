import { cn, getInitials } from '../../lib/utils';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({ name, src, size = 'md', online, className }: AvatarProps) {
  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      {src ? (
        <img
          src={src}
          alt={name}
          className={cn(
            SIZE_CLASSES[size],
            'rounded-full object-cover border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]',
          )}
        />
      ) : (
        <div
          className={cn(
            SIZE_CLASSES[size],
            'rounded-full flex items-center justify-center font-semibold bg-[var(--brand-soft)] text-[var(--brand-soft-text)] border border-[var(--border-subtle)]',
          )}
          aria-label={name}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[var(--success)] ring-2 ring-[var(--bg-surface)]"
          aria-label="Online"
        />
      )}
    </div>
  );
}
