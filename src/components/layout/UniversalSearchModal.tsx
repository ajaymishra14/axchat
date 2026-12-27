import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass, Megaphone, MessageSquare, Search, User, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface SearchResults {
  users: Array<{ id: string; username: string; display_name: string; avatar_url: string | null }>;
  messages: Array<{ id: string; conversation_id: string; body: string; created_at: string }>;
  channels: Array<{ id: string; handle: string; name: string; follower_count: number }>;
  communities: Array<{ id: string; conversation_id: string; name: string; description: string }>;
}

const EMPTY_RESULTS: SearchResults = { users: [], messages: [], channels: [], communities: [] };

export function UniversalSearchModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);

  useEffect(() => {
    const clean = query.trim();
    if (!supabase || clean.length < 2) {
      setResults(EMPTY_RESULTS);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = window.setTimeout(async () => {
      if (!supabase) return;
      const { data } = await supabase.rpc('universal_search', { p_query: clean });
      setLoading(false);
      setResults((data as SearchResults | null) ?? EMPTY_RESULTS);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query]);

  const totalCount =
    results.users.length +
    results.messages.length +
    results.channels.length +
    results.communities.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16 sm:pt-24 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search users, messages, channels, communities..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-3 space-y-4">
          {query.trim().length < 2 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Type at least 2 characters to search across AXChat.
            </p>
          ) : loading ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">Searching...</p>
          ) : totalCount === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">No results found.</p>
          ) : (
            <>
              {results.users.length > 0 && (
                <section className="space-y-1">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Users</p>
                  {results.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(`/chats?u=${encodeURIComponent(u.username)}`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <User className="h-4 w-4 text-[var(--brand)] shrink-0" />
                      <span className="font-medium truncate">{u.display_name}</span>
                      <span className="text-xs text-[var(--text-muted)]">@{u.username}</span>
                    </button>
                  ))}
                </section>
              )}

              {results.messages.length > 0 && (
                <section className="space-y-1">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Messages</p>
                  {results.messages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(`/chats?c=${encodeURIComponent(m.conversation_id)}`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <MessageSquare className="h-4 w-4 text-[var(--brand)] shrink-0" />
                      <span className="truncate flex-1">{m.body}</span>
                    </button>
                  ))}
                </section>
              )}

              {results.channels.length > 0 && (
                <section className="space-y-1">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Channels</p>
                  {results.channels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/channels');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Megaphone className="h-4 w-4 text-[var(--brand)] shrink-0" />
                      <span className="font-medium truncate">{ch.name}</span>
                      <span className="text-xs text-[var(--text-muted)]">@{ch.handle}</span>
                    </button>
                  ))}
                </section>
              )}

              {results.communities.length > 0 && (
                <section className="space-y-1">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Communities</p>
                  {results.communities.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(`/chats?c=${encodeURIComponent(g.conversation_id)}`);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Compass className="h-4 w-4 text-[var(--brand)] shrink-0" />
                      <span className="font-medium truncate">{g.name}</span>
                    </button>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
