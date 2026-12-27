import { Forward, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { getConversationAvatar, getConversationDisplayName } from '../../lib/messaging';
import type { ConversationSummary, MessageRecord } from '../../types/database';

interface ForwardModalProps {
  message: MessageRecord;
  conversations: ConversationSummary[];
  onClose: () => void;
  onForwardTo: (targetConversationId: string, message: MessageRecord) => Promise<void>;
}

export function ForwardModal({
  message,
  conversations,
  onClose,
  onForwardTo,
}: ForwardModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Forward className="h-4 w-4 text-[var(--brand)]" /> Forward Message
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 rounded-xl bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] line-clamp-2">
          {message.body || 'Message'}
        </p>

        <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
          {conversations.length === 0 ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">No conversations available.</p>
          ) : (
            conversations.map((item) => {
              const name = getConversationDisplayName(item);
              return (
                <button
                  key={item.conversation.id}
                  type="button"
                  onClick={() => void onForwardTo(item.conversation.id, message)}
                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <Avatar name={name} src={getConversationAvatar(item)} size="sm" />
                  <span className="truncate text-sm font-medium">{name}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
