import { useState } from 'react';
import { X } from 'lucide-react';

const EMOJI_GROUPS = [
  {
    label: 'Smileys',
    items: ['😀', '😄', '😁', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤔', '😴', '🥳', '😭', '😡', '🤯', '🙏', '🙌', '👏', '🤝'],
  },
  {
    label: 'Reactions & Symbols',
    items: ['👍', '👎', '❤️', '🔥', '💯', '✨', '🎉', '🚀', '⭐', '💡', '✅', '❌', '⚡', '🎯', '📌', '🎵', '☕', '🌟', '💬', '🫶'],
  },
];

// Original AXChat stickers (pure Unicode + styled badge metadata, zero third-party/copyrighted assets)
export const AXCHAT_STICKERS = [
  { id: 'hey', emoji: '👋', label: 'HEY!' },
  { id: 'gg', emoji: '🏆', label: 'NICE ONE!' },
  { id: 'lol', emoji: '😂', label: 'HAHA!' },
  { id: 'love', emoji: '❤️', label: 'MUCH LOVE' },
  { id: 'fire', emoji: '🔥', label: 'ON FIRE' },
  { id: 'ok', emoji: '👌', label: 'GOT IT' },
  { id: 'wait', emoji: '⏳', label: 'ONE SEC' },
  { id: 'party', emoji: '🎉', label: 'CELEBRATE' },
];

interface EmojiStickerPickerProps {
  onPickEmoji: (emoji: string) => void;
  onSendSticker: (sticker: { id: string; emoji: string; label: string }) => void;
  onClose: () => void;
}

export function EmojiStickerPicker({ onPickEmoji, onSendSticker, onClose }: EmojiStickerPickerProps) {
  const [tab, setTab] = useState<'emoji' | 'stickers'>('emoji');

  return (
    <div className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-lg">
      <div className="flex items-center justify-between mb-2">
        <div className="flex gap-1 rounded-lg bg-[var(--bg-surface-muted)] p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('emoji')}
            className={`rounded-md px-2.5 py-1 cursor-pointer ${tab === 'emoji' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'}`}
          >
            Emojis
          </button>
          <button
            type="button"
            onClick={() => setTab('stickers')}
            className={`rounded-md px-2.5 py-1 cursor-pointer ${tab === 'stickers' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'}`}
          >
            Stickers
          </button>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      </div>

      {tab === 'emoji' ? (
        <div className="space-y-2.5 max-h-48 overflow-y-auto">
          {EMOJI_GROUPS.map((g) => (
            <div key={g.label}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">{g.label}</p>
              <div className="grid grid-cols-10 gap-1">
                {g.items.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onPickEmoji(emoji)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto">
          {AXCHAT_STICKERS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onSendSticker(st)}
              className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-3 hover:border-[var(--brand)] hover:bg-[var(--brand-soft)]/40 transition-colors cursor-pointer"
            >
              <span className="text-3xl leading-none">{st.emoji}</span>
              <span className="mt-1 text-[10px] font-extrabold tracking-wide text-[var(--brand)]">{st.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
