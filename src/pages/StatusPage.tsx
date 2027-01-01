import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CircleDashed,
  Eye,
  ImagePlus,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchProfilesByIds } from '../lib/profiles';
import { optimizeImageForUpload } from '../lib/mediaOptimize';
import { formatRelativeTime } from '../lib/utils';
import type { StatusRecord, StatusViewRecord } from '../types/database';

const BG_COLORS = ['#0D9488', '#0284C7', '#4F46E5', '#BE123C', '#0F172A', '#B45309'];
const STATUS_REACTIONS = ['❤️', '🔥', '😂', '👏', '😮'];

export function StatusPage() {
  const { authUser, profile } = useAuth();
  const [statuses, setStatuses] = useState<StatusRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showComposer, setShowComposer] = useState<'none' | 'text' | 'media'>('none');
  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState(BG_COLORS[0]);
  const [privacy, setPrivacy] = useState<'everyone' | 'contacts'>('everyone');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewing, setViewing] = useState<StatusRecord | null>(null);
  const [viewingUrl, setViewingUrl] = useState<string | null>(null);
  const [viewers, setViewers] = useState<StatusViewRecord[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadStatuses = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from("statuses")
      .select("*")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    if (error) setNotice(error.message);
    const rows = (data as StatusRecord[] | null) ?? [];
    const pMap = await fetchProfilesByIds(rows.map((r) => r.user_id));
    setStatuses(rows.map((r) => ({ ...r, author: pMap.get(r.user_id) })));
    setLoading(false);
  }, [authUser]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const handleCreateText = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !authUser || !caption.trim()) return;
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.from('statuses').insert({
      user_id: authUser.id,
      media_type: 'text',
      caption: caption.trim(),
      background_color: bgColor,
      privacy,
    });
    setBusy(false);
    if (error) {
      setNotice(error.message);
      return;
    }
    setCaption('');
    setShowComposer('none');
    await loadStatuses();
  };

  const handleMediaFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase || !authUser) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      setNotice('Please select an image or MP4/WebM video.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setNotice('Status media must be 25 MB or smaller.');
      return;
    }

    setBusy(true);
    setNotice(null);
    const optimized = isImage ? await optimizeImageForUpload(file, 1440, 0.82) : file;
    const ext = optimized.name.split('.').pop()?.toLowerCase() || (isVideo ? 'mp4' : 'webp');
    const path = `${authUser.id}/status-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('statuses')
      .upload(path, optimized, { contentType: optimized.type, cacheControl: '86400' });

    if (upErr) {
      setBusy(false);
      setNotice(upErr.message);
      return;
    }

    const { error: dbErr } = await supabase.from('statuses').insert({
      user_id: authUser.id,
      media_type: isVideo ? 'video' : 'image',
      caption: caption.trim() || null,
      media_path: path,
      background_color: bgColor,
      privacy,
    });
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (dbErr) {
      setNotice(dbErr.message);
      return;
    }
    setCaption('');
    setShowComposer('none');
    await loadStatuses();
  };

  const openStatus = async (s: StatusRecord) => {
    setViewing(s);
    setViewingUrl(null);
    setViewers([]);
    if (!supabase || !authUser) return;

    if (s.media_path) {
      const { data } = await supabase.storage
        .from('statuses')
        .createSignedUrl(s.media_path, 3600);
      if (data?.signedUrl) setViewingUrl(data.signedUrl);
    }

    if (s.user_id !== authUser.id) {
      await supabase.from('status_views').upsert(
        { status_id: s.id, viewer_id: authUser.id, viewed_at: new Date().toISOString() },
        { onConflict: 'status_id,viewer_id' },
      );
    } else {
      const { data } = await supabase
        .from("status_views")
        .select("*")
        .eq("status_id", s.id)
        .order("viewed_at", { ascending: false });
      const vRows = (data as StatusViewRecord[] | null) ?? [];
      const vMap = await fetchProfilesByIds(vRows.map((v) => v.viewer_id));
      setViewers(vRows.map((v) => ({ ...v, viewer: vMap.get(v.viewer_id) })));
    }
  };

  const reactToStatus = async (emoji: string) => {
    if (!supabase || !authUser || !viewing) return;
    await supabase.from('status_views').upsert(
      { status_id: viewing.id, viewer_id: authUser.id, reaction: emoji, viewed_at: new Date().toISOString() },
      { onConflict: 'status_id,viewer_id' },
    );
    setNotice(`Reacted ${emoji} to status.`);
  };

  const deleteStatus = async (s: StatusRecord) => {
    if (!supabase) return;
    await supabase.from('statuses').delete().eq('id', s.id);
    if (s.media_path) await supabase.storage.from('statuses').remove([s.media_path]);
    setViewing(null);
    await loadStatuses();
  };

  const myStatuses = statuses.filter((s) => s.user_id === authUser?.id);
  const otherStatuses = statuses.filter((s) => s.user_id !== authUser?.id);

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 sm:px-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.035em]">Status</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">24-hour updates visible to your selected audience</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowComposer(showComposer === 'text' ? 'none' : 'text')}
            icon={<Type className="h-3.5 w-3.5" />}
          >
            Text
          </Button>
          <Button
            size="sm"
            onClick={() => setShowComposer(showComposer === 'media' ? 'none' : 'media')}
            icon={<ImagePlus className="h-3.5 w-3.5" />}
          >
            Photo / Video
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {notice && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showComposer !== 'none' && (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {showComposer === 'text' ? 'New Text Status' : 'Upload Photo or Video Status'}
              </h2>
              <button type="button" onClick={() => setShowComposer('none')} className="cursor-pointer text-[var(--text-muted)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)]">Audience:</span>
              <select
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as 'everyone' | 'contacts')}
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs"
              >
                <option value="everyone">Everyone</option>
                <option value="contacts">Contacts only</option>
              </select>
            </div>

            {showComposer === 'text' ? (
              <form onSubmit={handleCreateText} className="space-y-3">
                <div
                  className="rounded-2xl p-6 text-center transition-colors"
                  style={{ backgroundColor: bgColor }}
                >
                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="Share an update for 24 hours..."
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    className="w-full resize-none bg-transparent text-center text-lg font-semibold text-white placeholder:text-white/70 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    {BG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBgColor(c)}
                        className={`h-6 w-6 rounded-full cursor-pointer border-2 ${
                          bgColor === c ? 'border-[var(--text-primary)] scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`Color ${c}`}
                      />
                    ))}
                  </div>
                  <Button type="submit" size="sm" loading={busy} disabled={!caption.trim()} icon={<Plus className="h-3.5 w-3.5" />}>
                    Post Status
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Add an optional caption..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  className="hidden"
                  onChange={handleMediaFile}
                />
                <Button
                  loading={busy}
                  onClick={() => fileRef.current?.click()}
                  icon={<ImagePlus className="h-4 w-4" />}
                >
                  Choose Image or Video (max 25 MB)
                </Button>
              </div>
            )}
          </div>
        )}

        {/* My Status */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            My Status ({myStatuses.length})
          </h2>
          {myStatuses.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-center gap-3">
              <Avatar name={profile?.display_name ?? 'Me'} src={profile?.avatar_url} />
              <div className="flex-1">
                <p className="text-sm font-semibold">No active status</p>
                <p className="text-xs text-[var(--text-muted)]">Post a text, image, or video update that expires after 24 hours.</p>
              </div>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {myStatuses.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void openStatus(s)}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <div
                    className="h-12 w-12 shrink-0 rounded-xl flex items-center justify-center text-white text-xs font-bold ring-2 ring-[var(--brand)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                    style={{ backgroundColor: s.background_color }}
                  >
                    {s.media_type === 'text' ? 'Aa' : s.media_type.toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{s.caption || `${s.media_type} status`}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {formatRelativeTime(s.created_at)} · {s.privacy}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Updates */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Recent Updates ({otherStatuses.length})
          </h2>
          {loading ? (
            <p className="text-sm text-[var(--text-muted)]">Loading statuses...</p>
          ) : otherStatuses.length === 0 ? (
            <EmptyState
              icon={<CircleDashed className="h-6 w-6" />}
              title="No active updates yet"
              description="When contacts or public users post a 24-hour status, it will appear here in real time."
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {otherStatuses.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void openStatus(s)}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <Avatar
                    name={s.author?.display_name ?? s.author?.username ?? 'User'}
                    src={s.author?.avatar_url}
                    className="ring-2 ring-[var(--brand)] ring-offset-2 ring-offset-[var(--bg-surface)] rounded-full"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {s.author?.display_name ?? s.author?.username ?? 'AXChat User'}
                    </p>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      @{s.author?.username ?? 'user'} · {formatRelativeTime(s.created_at)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen Status Viewer */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl shadow-2xl" style={{ backgroundColor: viewing.background_color }}>
            <div className="flex items-center justify-between bg-black/35 px-4 py-3 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={viewing.author?.display_name ?? 'User'}
                  src={viewing.author?.avatar_url}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {viewing.user_id === authUser?.id ? 'My Status' : viewing.author?.display_name ?? 'User'}
                  </p>
                  <p className="text-[11px] opacity-80">{formatRelativeTime(viewing.created_at)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {viewing.user_id === authUser?.id && (
                  <button
                    type="button"
                    onClick={() => void deleteStatus(viewing)}
                    className="rounded-lg p-1.5 hover:bg-white/20 cursor-pointer"
                    title="Delete status"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewing(null)}
                  className="rounded-lg p-1.5 hover:bg-white/20 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex min-h-[340px] flex-col items-center justify-center p-6 text-center text-white">
              {viewing.media_type === 'image' && viewingUrl ? (
                <img src={viewingUrl} alt={viewing.caption ?? 'Status'} className="max-h-[380px] rounded-xl object-contain" />
              ) : viewing.media_type === 'video' && viewingUrl ? (
                <video src={viewingUrl} controls autoPlay className="max-h-[380px] rounded-xl" />
              ) : (
                <p className="text-2xl font-bold leading-snug">{viewing.caption}</p>
              )}
              {viewing.media_type !== 'text' && viewing.caption && (
                <p className="mt-3 text-sm bg-black/40 rounded-xl px-3 py-1.5">{viewing.caption}</p>
              )}
            </div>

            <div className="bg-black/45 px-4 py-3 text-white">
              {viewing.user_id === authUser?.id ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="h-4 w-4" /> {viewers.length} viewer{viewers.length === 1 ? '' : 's'}
                  </span>
                  {viewers.length > 0 && (
                    <span className="truncate opacity-80">
                      {viewers.map((v) => `@${v.viewer?.username ?? 'user'}${v.reaction ? ` ${v.reaction}` : ''}`).join(', ')}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3">
                  {STATUS_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => void reactToStatus(emoji)}
                      className="text-xl hover:scale-125 transition-transform cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
