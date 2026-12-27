import { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatRelativeTime } from '../../lib/utils';

interface StarredRow {
  message_id: string;
  conversation_id: string;
  conversation_title: string;
  sender_name: string;
  body: string;
  message_type: string;
  created_at: string;
  starred_at: string;
}

interface StarredMessagesModalProps {
  onClose: () => void;
  onOpenChat: (conversationId: string, messageId: string) => void;
}

export function StarredMessagesModal({ onClose, onOpenChat }: StarredMessagesModalProps) {
  const [rows, setRows] = useState<StarredRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    void supabase.rpc('get_my_starred_messages').then(({ data }) => {
      setRows((data as StarredRow[] | null) ?? []);
      setLoading(false);
    });
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500 fill-amber-500" /> Starred Messages
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {loading ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">Loading starred messages...</p>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">
              No starred messages yet. Bookmark any message inside a chat to save it here.
            </p>
          ) : (
            rows.map((r) => (
              <button
                key={r.message_id}
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChat(r.conversation_id, r.message_id);
                }}
                className="w-full p-4 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--brand)] truncate">
                    {r.sender_name} · {r.conversation_title}
                  </span>
                  <span className="shrink-0">{formatRelativeTime(r.created_at)}</span>
                </div>
                <p className="text-sm text-[var(--text-primary)] line-clamp-2">{r.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
