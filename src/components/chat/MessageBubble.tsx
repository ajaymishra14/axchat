import { memo, useEffect, useState, type ReactNode } from 'react';
import {
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  MoreHorizontal,
  Copy,
  Download,
  EyeOff,
  FileText,
  Flag,
  Forward,
  MapPin,
  MessageSquare,
  Pencil,
  Pin,
  Reply,
  SmilePlus,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { getCachedSignedUrlSync, getSignedUrlCached } from '../../lib/signedUrlCache';
import {
  extractFirstUrl,
  formatMessageTime,
  parseMessageBlocks,
  QUICK_REACTIONS,
} from '../../lib/messaging';
import { cn } from '../../lib/utils';
import type { MessageRecord, PollWithData } from '../../types/database';

interface MessageBubbleProps {
  message: MessageRecord;
  isOwn: boolean;
  showSenderName: boolean;
  senderName: string;
  replyTarget?: MessageRecord | null;
  currentUserId: string;
  isBookmarked: boolean;
  onReply: (message: MessageRecord) => void;
  onEdit: (message: MessageRecord) => void;
  onDelete: (message: MessageRecord) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onTogglePin: (message: MessageRecord) => void;
  onToggleBookmark: (messageId: string) => void;
  onForward: (message: MessageRecord) => void;
  onReport?: (message: MessageRecord) => void;
  onVotePoll: (poll: PollWithData, optionId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}

function renderInlineFormatted(text: string, isOwn: boolean): ReactNode[] {
  const tokenRegex = /(\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`|https?:\/\/[^\s<>"')]+|@[a-z0-9_]{3,24})/gi;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^\*[^*\n]+\*$/.test(part)) return <strong key={idx}>{part.slice(1, -1)}</strong>;
    if (/^_[^_\n]+_$/.test(part)) return <em key={idx}>{part.slice(1, -1)}</em>;
    if (/^`[^`\n]+`$/.test(part)) {
      return (
        <code key={idx} className={cn('rounded px-1 py-0.5 font-mono text-[12px]', isOwn ? 'bg-black/20 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)]')}>
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      return (
        <a key={idx} href={part} target="_blank" rel="noopener noreferrer" className={cn('underline break-all', isOwn ? 'text-white' : 'text-[var(--brand)]')}>
          {part}
        </a>
      );
    }
    if (/^@[a-z0-9_]{3,24}$/i.test(part)) {
      return <span key={idx} className={cn('font-semibold', isOwn ? 'text-white/80' : 'text-[var(--brand)]')}>{part}</span>;
    }
    return <span key={idx}>{part}</span>;
  });
}

export const MessageBubble = memo(function MessageBubble({
  message,
  isOwn,
  showSenderName,
  senderName,
  replyTarget,
  currentUserId,
  isBookmarked,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onTogglePin,
  onToggleBookmark,
  onForward,
  onReport,
  onVotePoll,
  onJumpToMessage,
}: MessageBubbleProps) {
  const navigate = useNavigate();
  const [showPicker, setShowPicker] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [viewOnceState, setViewOnceState] = useState<'idle' | 'opened' | 'expired'>('idle');
  const [viewOnceModal, setViewOnceModal] = useState<{ url: string; mime: string; name: string } | null>(null);

  useEffect(() => {
    const atts = message.attachments ?? [];
    if (atts.length === 0 || message.is_view_once) return;
    let active = true;
    const immediate: Record<string, string> = {};
    const missing: typeof atts = [];
    for (const att of atts) {
      const hit = getCachedSignedUrlSync(att.storage_bucket, att.storage_path);
      if (hit) immediate[att.id] = hit;
      else missing.push(att);
    }
    if (Object.keys(immediate).length > 0) setSignedUrls(immediate);
    if (missing.length === 0) return;
    (async () => {
      const next: Record<string, string> = { ...immediate };
      await Promise.all(
        missing.map(async (att) => {
          const url = await getSignedUrlCached(att.storage_bucket, att.storage_path);
          if (url) next[att.id] = url;
        }),
      );
      if (active) setSignedUrls(next);
    })();
    return () => { active = false; };
  }, [message.attachments, message.is_view_once]);

  const openViewOnce = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('open_view_once_message', {
      p_message_id: message.id,
    });
    if (error || !data || !Array.isArray(data) || data.length === 0) {
      setViewOnceState('expired');
      return;
    }
    const row = data[0] as {
      already_viewed: boolean;
      storage_bucket: string | null;
      storage_path: string | null;
      file_name: string | null;
      mime_type: string | null;
    };
    if (row.already_viewed || !row.storage_bucket || !row.storage_path) {
      setViewOnceState('expired');
      return;
    }
    const { data: signed } = await supabase.storage
      .from(row.storage_bucket)
      .createSignedUrl(row.storage_path, 120);
    if (signed?.signedUrl) {
      setViewOnceModal({
        url: signed.signedUrl,
        mime: row.mime_type ?? 'image/jpeg',
        name: row.file_name ?? 'View-once media',
      });
      if (!isOwn) setViewOnceState('expired');
    }
  };

  if (message.message_type === 'system') {
    return (
      <div className="my-2 flex justify-center">
        <span className="rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
          {senderName} {message.body}
        </span>
      </div>
    );
  }

  const isDeleted = Boolean(message.deleted_at);
  const bodyText = isDeleted ? 'This message was deleted.' : (message.body ?? '');
  const sticker = message.metadata?.sticker as { emoji: string; label: string } | undefined;
  const contactCard = message.metadata?.contact_card as { display_name: string; username: string } | undefined;
  const blocks = !isDeleted && !sticker && !contactCard ? parseMessageBlocks(bodyText) : [];
  const firstUrl = !isDeleted && !sticker && !contactCard ? extractFirstUrl(bodyText) : null;

  const reactionMap = new Map<string, { count: number; mine: boolean }>();
  for (const r of message.reactions ?? []) {
    const prev = reactionMap.get(r.emoji) ?? { count: 0, mine: false };
    reactionMap.set(r.emoji, { count: prev.count + 1, mine: prev.mine || r.user_id === currentUserId });
  }

  const otherReceipts = (message.receipts ?? []).filter((r) => r.user_id !== currentUserId);
  const isRead = otherReceipts.some((r) => r.status === 'read');
  const isDelivered = otherReceipts.some((r) => r.status === 'delivered');

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div id={`msg-${message.id}`} className={cn('group flex w-full flex-col', isOwn ? 'items-end' : 'items-start')}>
      <div className={cn('flex max-w-[85%] sm:max-w-[72%] items-end gap-1.5', isOwn && 'flex-row-reverse')}>
        <div
          onDoubleClick={() => { if (!isDeleted && !message.id.startsWith('temp-')) onToggleReaction(message.id, '❤️'); }}
          className={cn(
            'relative max-w-full break-words rounded-[var(--radius-panel)] border px-4 py-2.5 text-sm leading-relaxed',
            sticker && !isDeleted
              ? 'bg-transparent border-transparent shadow-none px-1 py-1'
              : isOwn
                ? 'bg-[var(--brand-fill)] text-white border-transparent rounded-br-md'
                : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] rounded-bl-md',
            isDeleted && 'opacity-70 italic',
          )}
        >
          {showSenderName && !isOwn && (
            <p className="mb-0.5 text-[11px] font-semibold text-[var(--brand)]">{senderName}</p>
          )}

          {message.forwarded_from_id && !isDeleted && (
            <p className={cn('mb-1 flex items-center gap-1 text-[10px] italic', isOwn ? 'text-white/80' : 'text-[var(--text-muted)]')}>
              <Forward className="h-3 w-3" /> Forwarded
            </p>
          )}

          {replyTarget && !isDeleted && (
            <button
              type="button"
              onClick={() => onJumpToMessage?.(replyTarget.id)}
              className={cn(
                'mb-1.5 block w-full rounded-lg border-l-2 px-2.5 py-1 text-left text-xs cursor-pointer',
                isOwn ? 'border-white/70 bg-black/15 text-white/90' : 'border-[var(--brand)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]',
              )}
            >
              <span className="line-clamp-2">{replyTarget.deleted_at ? 'Deleted message' : (replyTarget.body || 'Message')}</span>
            </button>
          )}

          {isDeleted ? (
            <p className="text-xs">{bodyText}</p>
          ) : sticker ? (
            <div className="flex flex-col items-center rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-5 py-3 shadow-xs">
              <span className="text-5xl leading-none">{sticker.emoji}</span>
              <span className="mt-1.5 text-[11px] font-extrabold tracking-wide text-[var(--brand)]">{sticker.label}</span>
            </div>
          ) : contactCard ? (
            <div className={cn('min-w-[200px] rounded-xl border p-3 space-y-2', isOwn ? 'border-white/30 bg-black/15' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]')}>
              <div className="flex items-center gap-2.5">
                <div className={cn('flex h-9 w-9 items-center justify-center rounded-full', isOwn ? 'bg-white/20' : 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]')}>
                  <UserRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{contactCard.display_name}</p>
                  <p className="truncate text-xs opacity-80">@{contactCard.username}</p>
                </div>
              </div>
              {contactCard.username && (
                <button
                  type="button"
                  onClick={() => navigate(`/chats?u=${encodeURIComponent(contactCard.username)}`)}
                  className={cn('flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold cursor-pointer', isOwn ? 'bg-white/20 hover:bg-white/30 text-white' : 'bg-[var(--brand-fill)] text-white')}
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Message @{contactCard.username}
                </button>
              )}
            </div>
          ) : message.is_view_once ? (
            <button
              type="button"
              disabled={viewOnceState === 'expired'}
              onClick={() => void openViewOnce()}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                isOwn ? 'border-white/30 bg-black/15 text-white' : 'border-[var(--brand)]/40 bg-[var(--brand-soft)]/50 text-[var(--brand-soft-text)]',
              )}
            >
              <EyeOff className="h-4 w-4 shrink-0" />
              <span>{viewOnceState === 'expired' ? 'Opened (View-Once)' : 'View-Once Media — Tap to open'}</span>
            </button>
          ) : message.poll ? (
            <div className="min-w-[220px] space-y-2 py-0.5">
              <p className="font-semibold text-sm">{message.poll.question}</p>
              <div className="space-y-1.5">
                {message.poll.options.map((opt) => {
                  const optVotes = message.poll!.votes.filter((v) => v.option_id === opt.id);
                  const totalVotes = message.poll!.votes.length;
                  const pct = totalVotes > 0 ? Math.round((optVotes.length / totalVotes) * 100) : 0;
                  const voted = optVotes.some((v) => v.user_id === currentUserId);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onVotePoll(message.poll!, opt.id)}
                      className={cn(
                        'relative w-full overflow-hidden rounded-lg border px-3 py-1.5 text-left text-xs transition-colors cursor-pointer',
                        isOwn
                          ? voted ? 'border-white bg-black/25 text-white' : 'border-white/30 bg-black/10 text-white/90 hover:bg-black/20'
                          : voted ? 'border-[var(--brand)] bg-[var(--brand-soft)]/50 text-[var(--text-primary)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-muted)]',
                      )}
                    >
                      <span className={cn('absolute inset-y-0 left-0 opacity-20 transition-all', isOwn ? 'bg-white' : 'bg-[var(--brand)]')} style={{ width: `${pct}%` }} />
                      <span className="relative flex items-center justify-between gap-2">
                        <span className="font-medium">{opt.option_text}</span>
                        <span className="tabular-nums opacity-85">{optVotes.length} ({pct}%)</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className={cn('text-[10px]', isOwn ? 'text-white/80' : 'text-[var(--text-muted)]')}>
                {message.poll.votes.length} vote{message.poll.votes.length === 1 ? '' : 's'}
                {message.poll.allow_multiple ? ' · Multiple choice' : ' · Single choice'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 whitespace-pre-wrap">
              {(message.attachments ?? []).map((att) => {
                const url = signedUrls[att.id];
                if (!url) return <p key={att.id} className="text-xs opacity-75">Loading {att.file_name}...</p>;
                if (att.mime_type.startsWith('image/')) {
                  return <button key={att.id} type="button" onClick={() => setLightbox({ url, name: att.file_name })} className="block cursor-zoom-in"><img src={url} alt={att.file_name} loading="lazy" decoding="async" className="max-h-64 rounded-xl object-cover" /></button>;
                }
                if (att.mime_type.startsWith('video/')) {
                  return <video key={att.id} src={url} controls preload="metadata" className="max-h-64 rounded-xl" />;
                }
                if (att.mime_type.startsWith('audio/') || message.message_type === 'voice') {
                  return <audio key={att.id} src={url} controls preload="metadata" className="w-56 sm:w-64 h-10" />;
                }
                return (
                  <a
                    key={att.id}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={att.file_name}
                    className={cn('flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs', isOwn ? 'border-white/30 bg-black/15' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]')}
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate flex-1 font-medium">{att.file_name}</span>
                    <Download className="h-3.5 w-3.5 shrink-0" />
                  </a>
                );
              })}

              {typeof message.metadata?.lat === 'number' && typeof message.metadata?.lng === 'number' && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${message.metadata.lat}&mlon=${message.metadata.lng}#map=16/${message.metadata.lat}/${message.metadata.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-xs', isOwn ? 'border-white/30 bg-black/15' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]')}
                >
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span className="font-medium">Shared location ({Number(message.metadata.lat).toFixed(4)}, {Number(message.metadata.lng).toFixed(4)})</span>
                </a>
              )}

              {blocks.map((block, i) =>
                block.type === 'code' ? (
                  <div key={i} className="overflow-hidden rounded-xl border border-black/20 bg-slate-950 text-slate-100 my-1">
                    <div className="flex items-center justify-between bg-slate-900 px-3 py-1 text-[10px] text-slate-400">
                      <span className="font-mono">{block.lang}</span>
                      <button type="button" onClick={() => void copyText(block.content)} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                        <Copy className="h-3 w-3" />
                        {copiedCode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-3 text-xs font-mono leading-relaxed"><code>{block.content}</code></pre>
                  </div>
                ) : (
                  <p key={i}>{renderInlineFormatted(block.content, isOwn)}</p>
                ),
              )}

              {firstUrl && (
                <a
                  href={firstUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('mt-1 block rounded-xl border px-3 py-2 text-xs transition-colors', isOwn ? 'border-white/25 bg-black/15 text-white/90 hover:bg-black/25' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]')}
                >
                  <p className="font-semibold truncate">
                    {(() => { try { return new URL(firstUrl).hostname; } catch { return 'External Link'; } })()}
                  </p>
                  <p className="truncate opacity-80">{firstUrl}</p>
                </a>
              )}
            </div>
          )}

          <div className={cn('mt-1 flex items-center justify-end gap-1 text-[10px]', sticker && !isDeleted ? 'text-[var(--text-muted)]' : isOwn ? 'text-white/80' : 'text-[var(--text-muted)]')}>
            {message.is_pinned && <Pin className="h-2.5 w-2.5" />}
            {isBookmarked && <Bookmark className="h-2.5 w-2.5 fill-current" />}
            {message.edited_at && !isDeleted && <span>edited</span>}
            <span>{formatMessageTime(message.created_at)}</span>
            {isOwn && !isDeleted && (
              message.id.startsWith("temp-") ? <Clock className="h-3 w-3 opacity-80" aria-label="Sending" />
                : isRead ? <CheckCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-label="Read" />
                : isDelivered ? <CheckCheck className="h-3.5 w-3.5 opacity-80" aria-label="Delivered" />
                : <Check className="h-3.5 w-3.5 opacity-80" aria-label="Sent" />
            )}
          </div>
        </div>

        {/* Mobile-friendly action button + Desktop hover toolbar */}
        {!isDeleted && !message.id.startsWith("temp-") && (
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => { setShowMenu((p) => !p); setShowPicker(false); }}
              aria-label="Message actions"
              className="md:hidden rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            <div className={cn("items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 shadow-sm", showMenu ? "flex absolute bottom-full mb-1 z-20 " + (isOwn ? "right-0" : "left-0") : "hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity")}>
            <button type="button" onClick={() => setShowPicker((p) => !p)} title="React" className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><SmilePlus className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => onReply(message)} title="Reply" className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Reply className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => void copyText(bodyText)} title="Copy" className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Copy className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => onTogglePin(message)} title={message.is_pinned ? 'Unpin' : 'Pin'} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Pin className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => onToggleBookmark(message.id)} title={isBookmarked ? 'Remove bookmark' : 'Bookmark'} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Bookmark className={cn('h-3.5 w-3.5', isBookmarked && 'fill-current text-[var(--brand)]')} /></button>
            <button type="button" onClick={() => onForward(message)} title="Forward" className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Forward className="h-3.5 w-3.5" /></button>
            {!isOwn && onReport && (
              <button type="button" onClick={() => onReport(message)} title="Report" className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"><Flag className="h-3.5 w-3.5" /></button>
            )}
            {isOwn && !message.poll && !sticker && (
              <button type="button" onClick={() => onEdit(message)} title="Edit" className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
            )}
            {isOwn && (
              <button type="button" onClick={() => onDelete(message)} title="Delete" className="rounded-lg p-1 text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
            )}

            </div>
            {showPicker && (
              <div className={cn('absolute bottom-full mb-1.5 z-20 flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 shadow-md', isOwn ? 'right-0' : 'left-0')}>
                {QUICK_REACTIONS.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => { onToggleReaction(message.id, emoji); setShowPicker(false); }} className="text-base hover:scale-125 transition-transform cursor-pointer px-0.5">{emoji}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {reactionMap.size > 0 && (
        <div className={cn('mt-1 flex flex-wrap gap-1', isOwn ? 'justify-end' : 'justify-start')}>
          {Array.from(reactionMap.entries()).map(([emoji, info]) => (
            <button key={emoji} type="button" onClick={() => onToggleReaction(message.id, emoji)} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors cursor-pointer', info.mine ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]')}>
              <span>{emoji}</span>
              <span className="tabular-nums font-medium">{info.count}</span>
            </button>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/92 p-4" onClick={() => setLightbox(null)}>
          <div className="flex w-full max-w-4xl items-center justify-between pb-3 text-white" onClick={(e) => e.stopPropagation()}>
            <span className="truncate text-sm font-medium pr-4">{lightbox.name}</span>
            <div className="flex items-center gap-2">
              <a href={lightbox.url} download={lightbox.name} className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs hover:bg-white/25">
                <Download className="h-3.5 w-3.5" /> Download
              </a>
              <button type="button" onClick={() => setLightbox(null)} className="rounded-xl p-1.5 hover:bg-white/20 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
          </div>
          <img src={lightbox.url} alt={lightbox.name} className="max-h-[82vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {viewOnceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4">
          <div className="relative max-w-2xl w-full text-center space-y-3">
            <div className="flex items-center justify-between text-white">
              <span className="text-xs font-medium inline-flex items-center gap-1.5"><EyeOff className="h-4 w-4 text-[var(--accent)]" /> View-Once · Closes permanently after viewing</span>
              <button type="button" onClick={() => setViewOnceModal(null)} className="rounded-lg p-1.5 hover:bg-white/20 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            {viewOnceModal.mime.startsWith('video/') ? (
              <video src={viewOnceModal.url} controls autoPlay className="max-h-[75vh] mx-auto rounded-2xl" />
            ) : (
              <img src={viewOnceModal.url} alt={viewOnceModal.name} className="max-h-[75vh] mx-auto rounded-2xl object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
});
