import { useState } from 'react';
import {
  Archive,
  BellOff,
  MailOpen,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  Search,
  Star,
  Users,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import {
  formatListTime,
  getConversationAvatar,
  getConversationDisplayName,
} from '../../lib/messaging';
import { cn } from '../../lib/utils';
import type { ConversationSummary } from '../../types/database';

type FilterTab = 'all' | 'direct' | 'group' | 'unread' | 'archived';

interface ChatListSidebarProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  onlineIds: Set<string>;
  loading: boolean;
  onSelect: (conversationId: string) => void;
  onNewGroup: () => void;
  onFindUsers: () => void;
  onOpenStarred: () => void;
  onTogglePinChat: (conversationId: string) => void;
  onToggleMuteChat: (conversationId: string, currentlyMuted: boolean) => void;
  onToggleArchiveChat: (conversationId: string) => void;
  onToggleUnreadChat: (conversationId: string, hasUnread: boolean) => void;
}

export function ChatListSidebar({
  conversations,
  activeId,
  onlineIds,
  loading,
  onSelect,
  onNewGroup,
  onFindUsers,
  onOpenStarred,
  onTogglePinChat,
  onToggleMuteChat,
  onToggleArchiveChat,
  onToggleUnreadChat,
}: ChatListSidebarProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const archivedCount = conversations.filter((c) => c.myMember.archived).length;
  const q = search.trim().toLowerCase();

  const filtered = conversations
    .filter((item) => {
      if (filter === 'archived') {
        if (!item.myMember.archived) return false;
      } else if (item.myMember.archived) {
        return false;
      }
      if (filter === 'direct' && item.conversation.type !== 'direct') return false;
      if (filter === 'group' && item.conversation.type === 'direct') return false;
      if (filter === 'unread' && item.myMember.unread_count <= 0) return false;
      if (!q) return true;
      const name = getConversationDisplayName(item).toLowerCase();
      const preview = (item.conversation.last_message_preview ?? '').toLowerCase();
      const uname = (item.otherProfile?.username ?? '').toLowerCase();
      return name.includes(q) || preview.includes(q) || uname.includes(q);
    })
    .sort((a, b) => {
      const aPin = a.myMember.is_pinned ? 1 : 0;
      const bPin = b.myMember.is_pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      const aTime = a.conversation.last_message_at ? new Date(a.conversation.last_message_at).getTime() : 0;
      const bTime = b.conversation.last_message_at ? new Date(b.conversation.last_message_at).getTime() : 0;
      return bTime - aTime;
    });

  return (
    <div className="flex h-full flex-col bg-[var(--bg-surface)]">
      <div className="px-4 pt-4 pb-3 border-b border-[var(--border-subtle)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Chats</h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              {conversations.length - archivedCount} active
              {archivedCount > 0 ? ` · ${archivedCount} archived` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={onOpenStarred} title="Starred messages" aria-label="Starred messages">
              <Star className="h-4 w-4 text-amber-500" />
            </Button>
            <Button variant="secondary" size="sm" onClick={onNewGroup} title="New Group" aria-label="Create new group" icon={<Users className="h-3.5 w-3.5" />} />
            <Button size="sm" onClick={onFindUsers} title="Message by @username" aria-label="Start a new chat by username" icon={<MessageSquarePlus className="h-3.5 w-3.5" />}>
              New
            </Button>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: 'Unread' },
              { id: 'direct', label: 'Direct' },
              { id: 'group', label: 'Groups' },
              { id: 'archived', label: archivedCount > 0 ? `Archived (${archivedCount})` : 'Archived' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer shrink-0',
                filter === tab.id ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]',
              )}
            >
              {tab.id === 'archived' && <Archive className="h-3 w-3" />}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto" onClick={() => menuOpenId && setMenuOpenId(null)}>
        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="h-10 w-10 rounded-full bg-[var(--bg-surface-muted)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-28 rounded bg-[var(--bg-surface-muted)]" />
                  <div className="h-2.5 w-44 rounded bg-[var(--bg-surface-muted)]" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {filter === 'archived' ? 'No archived chats' : conversations.length === 0 ? 'No conversations yet' : 'No matching chats'}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {filter === 'archived' ? 'Archive any conversation to keep your inbox tidy.' : conversations.length === 0 ? 'Tap New to message by @username or create a group.' : 'Try a different search query or filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {filtered.map((item) => {
              const cid = item.conversation.id;
              const name = getConversationDisplayName(item);
              const avatar = getConversationAvatar(item);
              const isSelected = cid === activeId;
              const isOnline = item.conversation.type === 'direct' && Boolean(item.otherProfile?.id && onlineIds.has(item.otherProfile.id));
              const isMuted = Boolean(item.myMember.muted_until && new Date(item.myMember.muted_until) > new Date());
              const unread = item.myMember.unread_count;

              return (
                <div key={cid} className={cn('relative group flex items-center gap-2 px-3 py-2.5 transition-colors', isSelected ? 'bg-[var(--brand-soft)]/60' : 'hover:bg-[var(--bg-surface-muted)]')}>
                  <button
                    type="button"
                    onClick={() => onSelect(cid)}
                    className="flex flex-1 min-w-0 items-center gap-3 text-left cursor-pointer"
                  >
                    <Avatar name={name} src={avatar} size="md" online={isOnline} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{name}</p>
                        <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{formatListTime(item.conversation.last_message_at)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-[var(--text-secondary)]">{item.conversation.last_message_preview || 'No messages yet'}</p>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.myMember.is_pinned && <Pin className="h-3 w-3 text-[var(--text-muted)]" />}
                          {isMuted && <BellOff className="h-3 w-3 text-[var(--text-muted)]" />}
                          {unread > 0 && (
                            <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold text-white', isMuted ? 'bg-[var(--text-muted)]' : 'bg-[var(--brand)]')}>
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label="Chat actions"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpenId(menuOpenId === cid ? null : cid);
                    }}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>

                  {menuOpenId === cid && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-3 top-11 z-30 w-44 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 shadow-xl text-xs"
                    >
                      <button type="button" onClick={() => { setMenuOpenId(null); onTogglePinChat(cid); }} className="flex w-full items-center gap-2 px-3.5 py-2 hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                        <Pin className="h-3.5 w-3.5" /> {item.myMember.is_pinned ? 'Unpin chat' : 'Pin chat'}
                      </button>
                      <button type="button" onClick={() => { setMenuOpenId(null); onToggleMuteChat(cid, isMuted); }} className="flex w-full items-center gap-2 px-3.5 py-2 hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                        <BellOff className="h-3.5 w-3.5" /> {isMuted ? 'Unmute' : 'Mute'}
                      </button>
                      <button type="button" onClick={() => { setMenuOpenId(null); onToggleUnreadChat(cid, unread > 0); }} className="flex w-full items-center gap-2 px-3.5 py-2 hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                        <MailOpen className="h-3.5 w-3.5" /> {unread > 0 ? 'Mark as read' : 'Mark as unread'}
                      </button>
                      <button type="button" onClick={() => { setMenuOpenId(null); onToggleArchiveChat(cid); }} className="flex w-full items-center gap-2 px-3.5 py-2 hover:bg-[var(--bg-surface-muted)] cursor-pointer">
                        <Archive className="h-3.5 w-3.5" /> {item.myMember.archived ? 'Unarchive' : 'Archive'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
