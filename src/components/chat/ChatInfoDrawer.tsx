import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  BellOff,
  Bookmark,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Eraser,
  FileText,
  Flag,
  Image as ImageIcon,
  Link2,
  LogOut,
  Monitor,
  Phone,
  Video,
  NotebookPen,
  Palette,
  Pin,
  Plus,
  Search,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { supabase } from '../../lib/supabase';
import { fetchProfilesByIds, saveContactName } from '../../lib/profiles';
import {
  DISAPPEARING_OPTIONS,
  extractFirstUrl,
  formatDisappearingLabel,
  formatMessageTime,
  getConversationAvatar,
  getConversationDisplayName,
} from '../../lib/messaging';
import type {
  ContactRecord,
  ConversationSummary,
  EventRecord,
  EventRsvpRecord,
  MessageRecord,
} from '../../types/database';

type DrawerTab = 'overview' | 'media' | 'events' | 'notes' | 'pinned' | 'saved';

interface ChatInfoDrawerProps {
  currentUserId: string;
  summary: ConversationSummary;
  messages: MessageRecord[];
  bookmarkedIds: Set<string>;
  onlineIds: Set<string>;
  onClose: () => void;
  onJumpToMessage: (messageId: string) => void;
  onUpdateDisappearing: (seconds: number | null) => Promise<void>;
  onToggleArchive: () => Promise<void>;
  onToggleMute: () => Promise<void>;
  onUpdateWallpaper: (wp: string) => Promise<void>;
  onExportChat: () => void;
  onClearChat: () => Promise<void>;
  onRefreshConversations: () => Promise<void>;
  onLeaveConversation: () => Promise<void>;
  onReportUser: (userId: string, label: string) => void;
  onStartCall?: (type: 'audio' | 'video', screenShare?: boolean) => void;
}

export function ChatInfoDrawer({
  currentUserId,
  summary,
  messages,
  bookmarkedIds,
  onlineIds,
  onClose,
  onJumpToMessage,
  onUpdateDisappearing,
  onToggleArchive,
  onToggleMute,
  onUpdateWallpaper,
  onExportChat,
  onClearChat,
  onRefreshConversations,
  onLeaveConversation,
  onReportUser,
  onStartCall,
}: ChatInfoDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tab, setTab] = useState<DrawerTab>('overview');
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Add member
  const [showAddMember, setShowAddMember] = useState(false);
  const [contacts, setContacts] = useState<ContactRecord[]>([]);

  // Events
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [rsvps, setRsvps] = useState<EventRsvpRecord[]>([]);
  const [eventTitle, setEventTitle] = useState('');
  const [eventStartsAt, setEventStartsAt] = useState('');
  const [eventLocation, setEventLocation] = useState('');

  // Shared note
  const [noteContent, setNoteContent] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [savedNameInput, setSavedNameInput] = useState(summary.otherNickname ?? '');
  const [nameSavedOk, setNameSavedOk] = useState(false);

  useEffect(() => { setSavedNameInput(summary.otherNickname ?? ''); }, [summary.otherNickname, summary.conversation.id]);
  const convId = summary.conversation.id;
  const isGroup = summary.conversation.type !== 'direct';
  const isAdmin = summary.myMember.role === 'owner' || summary.myMember.role === 'admin';

  const loadExtras = useCallback(async () => {
    if (!supabase) return;
    if (isGroup) {
      const { data: grp } = await supabase
        .from('groups')
        .select('invite_code')
        .eq('conversation_id', convId)
        .maybeSingle();
      setInviteCode((grp as { invite_code?: string } | null)?.invite_code ?? null);
    }

    const [{ data: evRows }, { data: noteRow }] = await Promise.all([
      supabase.from('events').select('*').eq('conversation_id', convId).order('starts_at', { ascending: true }),
      supabase.from('shared_notes').select('content').eq('conversation_id', convId).maybeSingle(),
    ]);
    const evs = (evRows as EventRecord[] | null) ?? [];
    setEvents(evs);
    if (evs.length > 0) {
      const { data: rRows } = await supabase
        .from('event_rsvps')
        .select('*')
        .in('event_id', evs.map((e) => e.id));
      setRsvps((rRows as EventRsvpRecord[] | null) ?? []);
    } else {
      setRsvps([]);
    }
    setNoteContent((noteRow as { content?: string } | null)?.content ?? '');
  }, [convId, isGroup]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  useEffect(() => {
    if (!showAddMember || !supabase) return;
    (async () => {
      const { data } = await supabase!.from("contacts").select("*").eq("owner_id", currentUserId);
      const rows = (data as ContactRecord[] | null) ?? [];
      const pMap = await fetchProfilesByIds(rows.map((r) => r.contact_id));
      setContacts(rows.map((r) => ({ ...r, profile: pMap.get(r.contact_id) as ContactRecord["profile"] })));
    })();
  }, [showAddMember, currentUserId]);

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !eventTitle.trim() || !eventStartsAt) return;
    await supabase.from('events').insert({
      conversation_id: convId,
      creator_id: currentUserId,
      title: eventTitle.trim(),
      location: eventLocation.trim(),
      starts_at: new Date(eventStartsAt).toISOString(),
    });
    setEventTitle('');
    setEventLocation('');
    setEventStartsAt('');
    await loadExtras();
  };

  const handleRsvp = async (eventId: string, status: 'going' | 'maybe' | 'not_going') => {
    if (!supabase) return;
    await supabase.from('event_rsvps').upsert(
      { event_id: eventId, user_id: currentUserId, status, updated_at: new Date().toISOString() },
      { onConflict: 'event_id,user_id' },
    );
    await loadExtras();
  };

  const handleSaveNote = async () => {
    if (!supabase) return;
    await supabase.from('shared_notes').upsert(
      { conversation_id: convId, content: noteContent, updated_by: currentUserId, updated_at: new Date().toISOString() },
      { onConflict: 'conversation_id' },
    );
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1500);
  };

  const copyInvite = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const name = getConversationDisplayName(summary);
  const avatar = getConversationAvatar(summary);
  const memberIds = new Set(summary.members.map((m) => m.user_id));

  const pinnedMessages = messages.filter((m) => m.is_pinned && !m.deleted_at);
  const savedMessages = messages.filter((m) => bookmarkedIds.has(m.id) && !m.deleted_at);
  const mediaAttachments = messages
    .filter((m) => !m.deleted_at && !m.is_view_once)
    .flatMap((m) => m.attachments ?? []);
  const sharedLinks = messages
    .filter((m) => !m.deleted_at && m.body)
    .map((m) => extractFirstUrl(m.body!))
    .filter((u): u is string => Boolean(u));

  const q = searchQuery.trim().toLowerCase();
  const searchMatches = q
    ? messages.filter((m) => !m.deleted_at && (m.body ?? '').toLowerCase().includes(q))
    : [];

  return (
    <aside className="flex h-full w-full lg:w-84 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h2 className="text-sm font-semibold">Chat Info</h2>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <Avatar name={name} src={avatar} size="xl" />
          </div>
          <div>
            <p className="font-bold text-base">{name}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {isGroup ? `${summary.members.length} members` : `@${summary.otherProfile?.username ?? "user"}`}
            </p>
          </div>
          {onStartCall && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button type="button" onClick={() => onStartCall("audio", false)} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-[11px] font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Phone className="h-4 w-4 text-[var(--brand)]" /> Voice
              </button>
              <button type="button" onClick={() => onStartCall("video", false)} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-[11px] font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Video className="h-4 w-4 text-[var(--brand)]" /> Video
              </button>
              <button type="button" onClick={() => onStartCall("video", true)} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-[11px] font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Monitor className="h-4 w-4 text-[var(--brand)]" /> Share
              </button>
            </div>
          )}
          {!isGroup && summary.otherProfile && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveContactName(currentUserId, summary.otherProfile!.id, savedNameInput);
                setNameSavedOk(true);
                window.setTimeout(() => setNameSavedOk(false), 1500);
                await onRefreshConversations();
              }}
              className="flex gap-1.5 text-left"
            >
              <input
                type="text"
                value={savedNameInput}
                onChange={(e) => setSavedNameInput(e.target.value)}
                placeholder="Save custom name..."
                className="h-8 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
              <Button type="submit" size="sm" variant="secondary">
                {nameSavedOk ? "Saved" : "Save"}
              </Button>
            </form>
          )}
        </div>

        {/* Search inside conversation */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search in conversation..."
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            />
          </div>
          {q && (
            <div className="max-h-40 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
              {searchMatches.length === 0 ? (
                <p className="p-3 text-xs text-[var(--text-muted)]">No matching messages.</p>
              ) : (
                searchMatches.map((m) => (
                  <button key={m.id} type="button" onClick={() => onJumpToMessage(m.id)} className="w-full p-2.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                    <p className="line-clamp-2 text-xs text-[var(--text-primary)]">{m.body}</p>
                    <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{formatMessageTime(m.created_at)}</p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--bg-surface-muted)] p-1 text-[11px] font-medium">
          {(
            [
              { id: 'overview', label: 'Info' },
              { id: 'media', label: `Media (${mediaAttachments.length})` },
              { id: 'events', label: `Events (${events.length})` },
              { id: 'notes', label: 'Notes' },
              { id: 'pinned', label: `Pin (${pinnedMessages.length})` },
              { id: 'saved', label: `Saved (${savedMessages.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-2 py-1 cursor-pointer transition-colors ${tab === t.id ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-secondary)]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <Clock className="h-3.5 w-3.5 text-[var(--brand)]" /> Disappearing messages
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {formatDisappearingLabel(summary.conversation.disappearing_seconds)}
                </span>
              </div>
              <select
                value={summary.conversation.disappearing_seconds ?? ''}
                onChange={(e) => void onUpdateDisappearing(e.target.value ? Number(e.target.value) : null)}
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs"
              >
                {DISAPPEARING_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.seconds ?? ''}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Palette className="h-3.5 w-3.5 text-[var(--brand)]" /> Chat Wallpaper
              </span>
              <select
                value={summary.myMember.wallpaper ?? 'default'}
                onChange={(e) => void onUpdateWallpaper(e.target.value)}
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs"
              >
                <option value="default">Default</option>
                <option value="teal">Teal Mist</option>
                <option value="slate">Slate Grid</option>
                <option value="sand">Warm Sand</option>
                <option value="midnight">Midnight</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void onToggleMute()} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <BellOff className="h-3.5 w-3.5" />
                {summary.myMember.muted_until && new Date(summary.myMember.muted_until) > new Date() ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" onClick={() => void onToggleArchive()} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Archive className="h-3.5 w-3.5" />
                {summary.myMember.archived ? 'Unarchive' : 'Archive'}
              </button>
              <button type="button" onClick={onExportChat} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Download className="h-3.5 w-3.5" /> Export .txt
              </button>
              <button type="button" onClick={() => void onClearChat()} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] py-2 text-xs font-medium text-[var(--danger)] hover:opacity-90 cursor-pointer">
                <Eraser className="h-3.5 w-3.5" /> Clear chat
              </button>
            </div>

            {!isGroup && summary.otherProfile && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                onClick={() => onReportUser(summary.otherProfile!.id, `@${summary.otherProfile!.username}`)}
                icon={<Flag className="h-3.5 w-3.5" />}
              >
                Report @{summary.otherProfile.username}
              </Button>
            )}

            {isGroup && (
              <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                {inviteCode && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="text-[10px] text-[var(--text-muted)]">Invite Code</p>
                      <p className="font-mono font-semibold truncate">{inviteCode}</p>
                    </div>
                    <button type="button" onClick={() => void copyInvite()} className="cursor-pointer text-[var(--brand)]">
                      {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                    <Users className="h-3.5 w-3.5" /> Members ({summary.members.length})
                  </h3>
                  {isAdmin && (
                    <button type="button" onClick={() => setShowAddMember((p) => !p)} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] cursor-pointer">
                      <UserPlus className="h-3.5 w-3.5" /> Add
                    </button>
                  )}
                </div>

                {showAddMember && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 space-y-1 max-h-36 overflow-y-auto">
                    {contacts.filter((c) => !memberIds.has(c.contact_id)).length === 0 ? (
                      <p className="p-2 text-xs text-[var(--text-muted)]">No extra contacts to add.</p>
                    ) : (
                      contacts.filter((c) => !memberIds.has(c.contact_id)).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={async () => {
                            await supabase?.rpc('add_group_member', { p_conversation_id: convId, p_user_id: c.contact_id });
                            setShowAddMember(false);
                            await onRefreshConversations();
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                        >
                          <span>{c.profile?.display_name ?? c.profile?.username}</span>
                          <Plus className="h-3.5 w-3.5 text-[var(--brand)]" />
                        </button>
                      ))
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  {summary.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={m.profile?.display_name ?? m.profile?.username ?? 'Member'} src={m.profile?.avatar_url} size="sm" online={onlineIds.has(m.user_id)} />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">{m.profile?.display_name ?? m.profile?.username ?? 'User'}</p>
                          <p className="truncate text-[10px] text-[var(--text-muted)]">@{m.profile?.username ?? 'member'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.role !== 'member' && (
                          <span className="rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold capitalize text-[var(--brand-soft-text)]">
                            {m.role}
                          </span>
                        )}
                        {isAdmin && m.user_id !== currentUserId && m.role !== 'owner' && (
                          <>
                            <button
                              type="button"
                              title={m.role === 'admin' ? 'Remove admin' : 'Make admin'}
                              onClick={async () => {
                                await supabase?.rpc('set_group_member_role', {
                                  p_conversation_id: convId,
                                  p_user_id: m.user_id,
                                  p_role: m.role === 'admin' ? 'member' : 'admin',
                                });
                                await onRefreshConversations();
                              }}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--brand)] cursor-pointer"
                            >
                              <Shield className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Remove member"
                              onClick={async () => {
                                await supabase?.rpc('remove_group_member', { p_conversation_id: convId, p_user_id: m.user_id });
                                await onRefreshConversations();
                              }}
                              className="p-1 text-[var(--danger)] cursor-pointer"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                  onClick={() => void onLeaveConversation()}
                  icon={<LogOut className="h-3.5 w-3.5" />}
                >
                  Leave Group
                </Button>
              </div>
            )}
          </div>
        )}

        {tab === 'media' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]"><ImageIcon className="h-3.5 w-3.5" /> Files & Media ({mediaAttachments.length})</h3>
              {mediaAttachments.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No shared files yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {mediaAttachments.map((att) => (
                    <div key={att.id} className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                      <FileText className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
                      <span className="truncate flex-1">{att.file_name}</span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">{Math.max(1, Math.round(att.size_bytes / 1024))} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]"><Link2 className="h-3.5 w-3.5" /> Shared Links ({sharedLinks.length})</h3>
              {sharedLinks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No links shared yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {sharedLinks.map((url, idx) => (
                    <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="block truncate rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--brand)] hover:underline">
                      {url}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'events' && (
          <div className="space-y-4">
            <form onSubmit={handleCreateEvent} className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="text-xs font-semibold flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-[var(--brand)]" /> New Event</p>
              <Input placeholder="Event title" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} />
              <Input type="datetime-local" value={eventStartsAt} onChange={(e) => setEventStartsAt(e.target.value)} />
              <Input placeholder="Location (optional)" value={eventLocation} onChange={(e) => setEventLocation(e.target.value)} />
              <Button type="submit" size="sm" className="w-full" disabled={!eventTitle.trim() || !eventStartsAt}>Create Event</Button>
            </form>

            {events.length === 0 ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-4">No events scheduled.</p>
            ) : (
              <div className="space-y-2">
                {events.map((ev) => {
                  const evRsvps = rsvps.filter((r) => r.event_id === ev.id);
                  const myStatus = evRsvps.find((r) => r.user_id === currentUserId)?.status;
                  const goingCount = evRsvps.filter((r) => r.status === 'going').length;
                  return (
                    <div key={ev.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
                      <p className="text-xs font-bold">{ev.title}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {new Date(ev.starts_at).toLocaleString()} {ev.location ? `· ${ev.location}` : ''}
                      </p>
                      <p className="text-[10px] text-[var(--brand)] font-medium">{goingCount} going</p>
                      <div className="flex gap-1.5">
                        {(['going', 'maybe', 'not_going'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleRsvp(ev.id, st)}
                            className={`flex-1 rounded-lg py-1 text-[10px] font-semibold capitalize cursor-pointer border ${myStatus === st ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'}`}
                          >
                            {st.replace('_', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold flex items-center gap-1.5"><NotebookPen className="h-3.5 w-3.5 text-[var(--brand)]" /> Shared Conversation Note</p>
            <textarea
              rows={8}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write shared reminders, meeting notes, or links..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            />
            <Button size="sm" onClick={() => void handleSaveNote()} className="w-full">
              {noteSaved ? 'Saved!' : 'Save Shared Note'}
            </Button>
          </div>
        )}

        {tab === 'pinned' && (
          pinnedMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">No pinned messages yet.</p>
          ) : (
            <div className="space-y-2">
              {pinnedMessages.map((m) => (
                <button key={m.id} type="button" onClick={() => onJumpToMessage(m.id)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--brand)] mb-1">
                    <Pin className="h-3 w-3" /> Pinned · {formatMessageTime(m.created_at)}
                  </div>
                  <p className="line-clamp-3 text-xs text-[var(--text-primary)]">{m.body}</p>
                </button>
              ))}
            </div>
          )
        )}

        {tab === 'saved' && (
          savedMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">No bookmarked messages yet.</p>
          ) : (
            <div className="space-y-2">
              {savedMessages.map((m) => (
                <button key={m.id} type="button" onClick={() => onJumpToMessage(m.id)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--brand)] mb-1">
                    <Bookmark className="h-3 w-3 fill-current" /> Saved · {formatMessageTime(m.created_at)}
                  </div>
                  <p className="line-clamp-3 text-xs text-[var(--text-primary)]">{m.body}</p>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </aside>
  );
}
