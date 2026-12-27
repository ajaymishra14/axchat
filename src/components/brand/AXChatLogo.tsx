import { cn } from '../../lib/utils';

interface AXChatLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZES = {
  sm: { box: 'h-8 w-8', text: 'text-base' },
  md: { box: 'h-10 w-10', text: 'text-xl' },
  lg: { box: 'h-12 w-12', text: 'text-2xl' },
};

export function AXChatLogo({ size = 'md', showWordmark = true, className }: AXChatLogoProps) {
  const dim = SIZES[size];
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <img
        src="/axchat-icon.svg"
        alt="AXChat logo"
        className={cn(dim.box, 'shrink-0 rounded-xl shadow-sm')}
      />
      {showWordmark && (
        <span className={cn(dim.text, 'font-bold tracking-tight text-[var(--text-primary)]')}>
          AX<span className="text-[var(--brand)]">Chat</span>
        </span>
      )}
    </div>
  );
}
