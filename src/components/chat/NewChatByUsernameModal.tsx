import { useEffect, useState } from 'react';
import { AtSign, MessageSquare, Search, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { supabase } from '../../lib/supabase';
import type { DiscoveredUser } from '../../types/database';

interface NewChatByUsernameModalProps {
  onClose: () => void;
  onStartChat: (user: DiscoveredUser) => Promise<void>;
}

export function NewChatByUsernameModal({
  onClose,
  onStartChat,
}: NewChatByUsernameModalProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [results, setResults] = useState<DiscoveredUser[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clean = query.trim().replace(/^@/, '').toLowerCase();
    if (!supabase || clean.length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const timer = window.setTimeout(async () => {
      if (!supabase) return;
      const { data, error: rpcErr } = await supabase.rpc('search_users', {
        p_query: clean,
        p_limit: 20,
      });
      setLoading(false);
      if (rpcErr) {
        setError(rpcErr.message);
        setResults([]);
        return;
      }
      setResults((data as DiscoveredUser[] | null) ?? []);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSelect = async (user: DiscoveredUser) => {
    setBusyId(user.id);
    setError(null);
    try {
      await onStartChat(user);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Message by @username</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Enter any AXChat username to start a private conversation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <Input
          autoFocus
          placeholder="Type @username or display name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={<AtSign className="h-4 w-4" />}
        />

        {error && (
          <p className="rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="max-h-72 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {query.trim().replace(/^@/, '').length < 2 ? (
            <div className="p-6 text-center text-xs text-[var(--text-muted)] space-y-1">
              <Search className="h-5 w-5 mx-auto opacity-60" />
              <p>Type at least 2 characters to find someone by username.</p>
            </div>
          ) : loading ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">Searching usernames...</p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--text-muted)]">
              No AXChat user found for <span className="font-semibold">@{query.trim().replace(/^@/, '')}</span>.
            </p>
          ) : (
            results.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={u.display_name} src={u.avatar_url} size="sm" online={u.is_online} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{u.display_name}</p>
                    <p className="truncate text-xs text-[var(--brand)]">@{u.username}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  loading={busyId === u.id}
                  onClick={() => void handleSelect(u)}
                  icon={<MessageSquare className="h-3.5 w-3.5" />}
                >
                  Chat
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
