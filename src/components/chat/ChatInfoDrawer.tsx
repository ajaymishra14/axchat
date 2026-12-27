import { useState } from 'react';
import { Archive, BellOff, Bookmark, Clock, Download, Eraser, Palette, Pin, Search, Users, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import {
  DISAPPEARING_OPTIONS,
  formatDisappearingLabel,
  formatMessageTime,
  getConversationAvatar,
  getConversationDisplayName,
} from '../../lib/messaging';
import type { ConversationSummary, MessageRecord } from '../../types/database';

interface ChatInfoDrawerProps {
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
}

export function ChatInfoDrawer({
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
}: ChatInfoDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tab, setTab] = useState<'overview' | 'pinned' | 'saved'>('overview');

  const name = getConversationDisplayName(summary);
  const avatar = getConversationAvatar(summary);
  const pinnedMessages = messages.filter((m) => m.is_pinned && !m.deleted_at);
  const savedMessages = messages.filter((m) => bookmarkedIds.has(m.id) && !m.deleted_at);
  const q = searchQuery.trim().toLowerCase();
  const searchMatches = q
    ? messages.filter((m) => !m.deleted_at && (m.body ?? '').toLowerCase().includes(q))
    : [];

  return (
    <aside className="flex h-full w-full lg:w-80 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h2 className="text-sm font-semibold">Chat Info</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <Avatar name={name} src={avatar} size="xl" />
          </div>
          <div>
            <p className="font-bold text-base">{name}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {summary.conversation.type === 'direct'
                ? `@${summary.otherProfile?.username ?? 'user'}`
                : `${summary.members.length} members`}
            </p>
          </div>
          {(summary.conversation.description || summary.otherProfile?.bio) && (
            <p className="text-xs text-[var(--text-secondary)]">
              {summary.conversation.type === 'direct'
                ? summary.otherProfile?.bio
                : summary.conversation.description}
            </p>
          )}
        </div>

        {/* Search within conversation */}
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
            <div className="max-h-48 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
              {searchMatches.length === 0 ? (
                <p className="p-3 text-xs text-[var(--text-muted)]">No matching messages.</p>
              ) : (
                searchMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onJumpToMessage(m.id)}
                    className="w-full p-2.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  >
                    <p className="line-clamp-2 text-xs text-[var(--text-primary)]">{m.body}</p>
                    <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                      {formatMessageTime(m.created_at)}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-surface-muted)] p-1 text-xs font-medium">
          {[
            { id: 'overview' as const, label: 'Info' },
            { id: 'pinned' as const, label: `Pinned (${pinnedMessages.length})` },
            { id: 'saved' as const, label: `Saved (${savedMessages.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg py-1.5 cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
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
                  <Clock className="h-3.5 w-3.5 text-[var(--brand)]" />
                  Disappearing messages
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {formatDisappearingLabel(summary.conversation.disappearing_seconds)}
                </span>
              </div>
              <select
                value={summary.conversation.disappearing_seconds ?? ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  void onUpdateDisappearing(val);
                }}
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              >
                {DISAPPEARING_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.seconds ?? ''}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Palette className="h-3.5 w-3.5 text-[var(--brand)]" /> Chat Wallpaper
              </span>
              <select
                value={summary.myMember.wallpaper ?? "default"}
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
                {summary.myMember.muted_until && new Date(summary.myMember.muted_until) > new Date() ? "Unmute" : "Mute"}
              </button>
              <button type="button" onClick={() => void onToggleArchive()} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Archive className="h-3.5 w-3.5" />
                {summary.myMember.archived ? "Unarchive" : "Archive"}
              </button>
              <button type="button" onClick={onExportChat} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                <Download className="h-3.5 w-3.5" /> Export .txt
              </button>
              <button type="button" onClick={() => void onClearChat()} className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] py-2 text-xs font-medium text-[var(--danger)] hover:opacity-90 cursor-pointer">
                <Eraser className="h-3.5 w-3.5" /> Clear chat
              </button>
            </div>

            {summary.conversation.type !== 'direct' && (
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  <Users className="h-3.5 w-3.5" /> Members ({summary.members.length})
                </h3>
                <div className="space-y-2">
                  {summary.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={m.profile?.display_name ?? m.profile?.username ?? 'Member'}
                          src={m.profile?.avatar_url}
                          size="sm"
                          online={onlineIds.has(m.user_id)}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">
                            {m.profile?.display_name ?? m.profile?.username ?? 'User'}
                          </p>
                          <p className="truncate text-[10px] text-[var(--text-muted)]">
                            @{m.profile?.username ?? 'member'}
                          </p>
                        </div>
                      </div>
                      {m.role !== 'member' && (
                        <span className="rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold capitalize text-[var(--brand-soft-text)]">
                          {m.role}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'pinned' && (
          pinnedMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">No pinned messages yet.</p>
          ) : (
            <div className="space-y-2">
              {pinnedMessages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onJumpToMessage(m.id)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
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
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onJumpToMessage(m.id)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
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
