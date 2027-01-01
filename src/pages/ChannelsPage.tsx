import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Megaphone, Plus, Search, Send, Trash2, Users, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { formatRelativeTime } from '../lib/utils';
import type { ChannelPostReactionRecord, ChannelPostRecord, ChannelRecord } from '../types/database';

const CHANNEL_REACTIONS = ['👍', '❤️', '🔥', '🎉', '😮'];

export function ChannelsPage() {
  const { authUser } = useAuth();
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [followedIds, setFollowedIds] = useState<Set<string>>(() => new Set());
  const [active, setActive] = useState<ChannelRecord | null>(null);
  const [search, setSearch] = useState('');
  const [posts, setPosts] = useState<ChannelPostRecord[]>([]);
  const [reactions, setReactions] = useState<ChannelPostReactionRecord[]>([]);
  const [newPost, setNewPost] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    if (!supabase || !authUser) return;
    const [{ data: chRows }, { data: followRows }] = await Promise.all([
      supabase.from('channels').select('*').order('follower_count', { ascending: false }),
      supabase.from('channel_followers').select('channel_id').eq('user_id', authUser.id),
    ]);
    setChannels((chRows as ChannelRecord[] | null) ?? []);
    setFollowedIds(new Set(((followRows as Array<{ channel_id: string }> | null) ?? []).map((f) => f.channel_id)));
  }, [authUser]);

  const loadPosts = useCallback(async (channelId: string) => {
    if (!supabase) return;
    const { data } = await supabase
      .from('channel_posts')
      .select('*')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: false });
    const rows = (data as ChannelPostRecord[] | null) ?? [];
    setPosts(rows);
    if (rows.length > 0) {
      const { data: rRows } = await supabase
        .from('channel_post_reactions')
        .select('*')
        .in('post_id', rows.map((r) => r.id));
      setReactions((rRows as ChannelPostReactionRecord[] | null) ?? []);
    } else {
      setReactions([]);
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (active) void loadPosts(active.id);
    else {
      setPosts([]);
      setReactions([]);
    }
  }, [active, loadPosts]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !authUser) return;
    const cleanHandle = handle.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!name.trim() || cleanHandle.length < 3) {
      setError('Enter a channel name and a handle (min 3 lowercase letters/numbers/underscores).');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('channels')
      .insert({
        name: name.trim(),
        handle: cleanHandle,
        description: description.trim(),
        owner_id: authUser.id,
        is_public: true,
      })
      .select('*')
      .single();
    setBusy(false);
    if (err || !data) {
      setError(err?.message ?? 'Could not create channel.');
      return;
    }
    setName('');
    setHandle('');
    setDescription('');
    setShowCreate(false);
    await loadChannels();
    setActive(data as ChannelRecord);
  };

  const toggleFollow = async (ch: ChannelRecord) => {
    if (!supabase || !authUser) return;
    if (followedIds.has(ch.id)) {
      await supabase.from('channel_followers').delete().eq('channel_id', ch.id).eq('user_id', authUser.id);
    } else {
      await supabase.from('channel_followers').insert({ channel_id: ch.id, user_id: authUser.id });
    }
    await loadChannels();
  };

  const handlePost = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !authUser || !active || !newPost.trim()) return;
    setBusy(true);
    const { error: err } = await supabase.from('channel_posts').insert({
      channel_id: active.id,
      author_id: authUser.id,
      body: newPost.trim(),
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNewPost('');
    await loadPosts(active.id);
  };

  const toggleReaction = async (postId: string, emoji: string) => {
    if (!supabase || !authUser || !active) return;
    const existing = reactions.find((r) => r.post_id === postId && r.user_id === authUser.id && r.emoji === emoji);
    if (existing) {
      await supabase.from('channel_post_reactions').delete().eq('id', existing.id);
    } else {
      await supabase.from('channel_post_reactions').insert({ post_id: postId, user_id: authUser.id, emoji });
    }
    await loadPosts(active.id);
  };

  const deleteChannel = async (ch: ChannelRecord) => {
    if (!supabase || !window.confirm(`Delete channel "${ch.name}"? This cannot be undone.`)) return;
    await supabase.from('channels').delete().eq('id', ch.id);
    setActive(null);
    await loadChannels();
  };

  const copyChannelHandle = async (handleVal: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/channels`);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 1500);
    } catch {
      // ignore clipboard errors
    }
    void handleVal;
  };

  const q = search.trim().toLowerCase();
  const visibleChannels = q
    ? channels.filter((c) => c.name.toLowerCase().includes(q) || c.handle.toLowerCase().includes(q))
    : channels;

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 sm:px-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.035em]">Channels</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Public broadcast channels & announcements</p>
        </div>
        <Button size="sm" onClick={() => setShowCreate(true)} icon={<Plus className="h-3.5 w-3.5" />}>
          Create
        </Button>
      </div>

      {error && (
        <div className="mx-5 mt-3 flex items-center justify-between rounded-xl bg-[var(--danger-soft)] px-3.5 py-2 text-xs text-[var(--danger)]">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <div className={`${active ? 'hidden md:flex' : 'flex'} w-full md:w-80 shrink-0 flex-col border-r border-[var(--border-subtle)]`}>
          <div className="p-3 border-b border-[var(--border-subtle)]">
            <Input
              placeholder="Search channels..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {visibleChannels.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                {channels.length === 0 ? 'No channels yet. Create the first public broadcast channel.' : 'No matching channels.'}
              </div>
            ) : (
              visibleChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActive(ch)}
                  className={`flex w-full items-center justify-between gap-3 p-4 text-left cursor-pointer transition-colors ${
                    active?.id === ch.id ? 'bg-[var(--brand-soft)]/60' : 'hover:bg-[var(--bg-surface-muted)]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{ch.name}</p>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      @{ch.handle} · {ch.follower_count} follower{ch.follower_count === 1 ? '' : 's'}
                    </p>
                  </div>
                  <Megaphone className="h-4 w-4 text-[var(--brand)] shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>

        <div className={`${active ? 'flex' : 'hidden md:flex'} flex-1 flex-col overflow-hidden`}>
          {!active ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={<Megaphone className="h-7 w-7" />}
                title="Select or create a channel"
                description="Channels let you broadcast updates to unlimited followers while keeping your profile private."
              />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActive(null)}
                    className="md:hidden rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="font-bold text-base truncate">{active.name}</h2>
                    <p className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> {active.follower_count} followers · @{active.handle}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void copyChannelHandle(active.handle)}
                    icon={copiedHandle ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
                  >
                    <span className="hidden sm:inline">{copiedHandle ? 'Copied' : 'Share'}</span>
                  </Button>
                  {active.owner_id === authUser?.id ? (
                    <Button variant="ghost" size="sm" onClick={() => void deleteChannel(active)} icon={<Trash2 className="h-4 w-4 text-[var(--danger)]" />} />
                  ) : (
                    <Button
                      size="sm"
                      variant={followedIds.has(active.id) ? 'secondary' : 'primary'}
                      onClick={() => void toggleFollow(active)}
                    >
                      {followedIds.has(active.id) ? 'Following' : 'Follow'}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {posts.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[var(--text-muted)]">No updates posted yet.</p>
                ) : (
                  posts.map((post) => {
                    const postReacts = reactions.filter((r) => r.post_id === post.id);
                    return (
                      <article key={post.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
                        <p className="text-sm whitespace-pre-wrap">{post.body}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1">
                            {CHANNEL_REACTIONS.map((emoji) => {
                              const count = postReacts.filter((r) => r.emoji === emoji).length;
                              const mine = postReacts.some((r) => r.emoji === emoji && r.user_id === authUser?.id);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void toggleReaction(post.id, emoji)}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs cursor-pointer transition-colors ${
                                    mine ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  {count > 0 && <span className="tabular-nums font-medium">{count}</span>}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                            <span>{formatRelativeTime(post.created_at)}</span>
                            {active.owner_id === authUser?.id && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await supabase?.from('channel_posts').delete().eq('id', post.id);
                                  await loadPosts(active.id);
                                }}
                                className="text-[var(--danger)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" /> Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              {active.owner_id === authUser?.id && (
                <form onSubmit={handlePost} className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                  <input
                    type="text"
                    placeholder="Broadcast an update..."
                    value={newPost}
                    onChange={(e) => setNewPost(e.target.value)}
                    className="h-10 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
                  />
                  <Button type="submit" loading={busy} disabled={!newPost.trim()} icon={<Send className="h-4 w-4" />}>
                    Post
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">Create Public Channel</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer text-[var(--text-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <Input label="Channel Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. AXChat Updates" />
              <Input label="Handle" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="e.g. axchat_news" />
              <Input label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What updates will you share?" />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
                <Button type="submit" loading={busy}>Create</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
