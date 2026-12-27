import { useEffect, useState, type ReactNode } from 'react';
import { FileText, MapPin, Download } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  Bookmark,
  Check,
  CheckCheck,
  Copy,
  Forward,
  Pencil,
  Pin,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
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
  onVotePoll: (poll: PollWithData, optionId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}

function renderInlineFormatted(text: string, isOwn: boolean): ReactNode[] {
  const tokenRegex = /(\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`|https?:\/\/[^\s<>"')]+|@[a-z0-9_]{3,24})/gi;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^\*[^*\n]+\*$/.test(part)) {
      return <strong key={idx}>{part.slice(1, -1)}</strong>;
    }
    if (/^_[^_\n]+_$/.test(part)) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (/^`[^`\n]+`$/.test(part)) {
      return (
        <code
          key={idx}
          className={cn(
            'rounded px-1 py-0.5 font-mono text-[12px]',
            isOwn ? 'bg-black/20 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)]',
          )}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={cn('underline break-all', isOwn ? 'text-white' : 'text-[var(--brand)]')}
        >
          {part}
        </a>
      );
    }
    if (/^@[a-z0-9_]{3,24}$/i.test(part)) {
      return (
        <span
          key={idx}
          className={cn(
            'font-semibold',
            isOwn ? 'text-teal-100' : 'text-[var(--brand)]',
          )}
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function MessageBubble({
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
  onVotePoll,
  onJumpToMessage,
}: MessageBubbleProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const atts = message.attachments ?? [];
    if (!supabase || atts.length === 0) return;
    let active = true;
    (async () => {
      const next: Record<string, string> = {};
      for (const att of atts) {
        const { data } = await supabase!.storage.from(att.storage_bucket).createSignedUrl(att.storage_path, 3600);
        if (data?.signedUrl) next[att.id] = data.signedUrl;
      }
      if (active) setSignedUrls(next);
    })();
    return () => { active = false; };
  }, [message.attachments]);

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
  const blocks = !isDeleted ? parseMessageBlocks(bodyText) : [];
  const firstUrl = !isDeleted ? extractFirstUrl(bodyText) : null;

  // Group reactions by emoji
  const reactionMap = new Map<string, { count: number; mine: boolean }>();
  for (const r of message.reactions ?? []) {
    const prev = reactionMap.get(r.emoji) ?? { count: 0, mine: false };
    reactionMap.set(r.emoji, {
      count: prev.count + 1,
      mine: prev.mine || r.user_id === currentUserId,
    });
  }

  // Delivery / Read status for own messages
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
    <div
      id={`msg-${message.id}`}
      className={cn(
        'group flex w-full flex-col',
        isOwn ? 'items-end' : 'items-start',
      )}
    >
      <div className={cn('flex max-w-[85%] sm:max-w-[72%] items-end gap-1.5', isOwn && 'flex-row-reverse')}>
        <div
          className={cn(
            'relative rounded-2xl px-3.5 py-2 shadow-xs border text-sm leading-relaxed break-words',
            isOwn
              ? 'bg-[var(--brand)] text-white border-[var(--brand)] rounded-br-md'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] rounded-bl-md',
            isDeleted && 'opacity-70 italic',
          )}
        >
          {showSenderName && !isOwn && (
            <p className="mb-0.5 text-[11px] font-semibold text-[var(--brand)]">{senderName}</p>
          )}

          {message.forwarded_from_id && !isDeleted && (
            <p className={cn('mb-1 flex items-center gap-1 text-[10px] italic', isOwn ? 'text-teal-100' : 'text-[var(--text-muted)]')}>
              <Forward className="h-3 w-3" /> Forwarded
            </p>
          )}

          {replyTarget && !isDeleted && (
            <button
              type="button"
              onClick={() => onJumpToMessage?.(replyTarget.id)}
              className={cn(
                'mb-1.5 block w-full rounded-lg border-l-2 px-2.5 py-1 text-left text-xs cursor-pointer',
                isOwn
                  ? 'border-white/70 bg-black/15 text-teal-50'
                  : 'border-[var(--brand)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]',
              )}
            >
              <span className="line-clamp-2">
                {replyTarget.deleted_at ? 'Deleted message' : (replyTarget.body || 'Message')}
              </span>
            </button>
          )}

          {isDeleted ? (
            <p className="text-xs">{bodyText}</p>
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
                          ? voted
                            ? 'border-white bg-black/25 text-white'
                            : 'border-white/30 bg-black/10 text-teal-50 hover:bg-black/20'
                          : voted
                            ? 'border-[var(--brand)] bg-[var(--brand-soft)]/50 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-muted)]',
                      )}
                    >
                      <span
                        className={cn(
                          'absolute inset-y-0 left-0 opacity-20 transition-all',
                          isOwn ? 'bg-white' : 'bg-[var(--brand)]',
                        )}
                        style={{ width: `${pct}%` }}
                      />
                      <span className="relative flex items-center justify-between gap-2">
                        <span className="font-medium">{opt.option_text}</span>
                        <span className="tabular-nums opacity-85">{optVotes.length} ({pct}%)</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className={cn('text-[10px]', isOwn ? 'text-teal-100' : 'text-[var(--text-muted)]')}>
                {message.poll.votes.length} vote{message.poll.votes.length === 1 ? '' : 's'}
                {message.poll.allow_multiple ? ' · Multiple choice' : ' · Single choice'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 whitespace-pre-wrap">
              {(message.attachments ?? []).map((att) => {
                const url = signedUrls[att.id];
                if (!url) return <p key={att.id} className="text-xs opacity-75">Loading {att.file_name}...</p>;
                if (att.mime_type.startsWith("image/")) {
                  return <a key={att.id} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={att.file_name} className="max-h-64 rounded-xl object-cover" /></a>;
                }
                if (att.mime_type.startsWith("video/")) {
                  return <video key={att.id} src={url} controls className="max-h-64 rounded-xl" />;
                }
                if (att.mime_type.startsWith("audio/") || message.message_type === "voice") {
                  return <audio key={att.id} src={url} controls className="w-56 sm:w-64 h-10" />;
                }
                return (
                  <a
                    key={att.id}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={att.file_name}
                    className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs", isOwn ? "border-white/30 bg-black/15" : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]")}
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate flex-1 font-medium">{att.file_name}</span>
                    <Download className="h-3.5 w-3.5 shrink-0" />
                  </a>
                );
              })}

              {typeof message.metadata?.lat === "number" && typeof message.metadata?.lng === "number" && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${message.metadata.lat}&mlon=${message.metadata.lng}#map=16/${message.metadata.lat}/${message.metadata.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-xs", isOwn ? "border-white/30 bg-black/15" : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]")}
                >
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span className="font-medium">Shared location ({Number(message.metadata.lat).toFixed(4)}, {Number(message.metadata.lng).toFixed(4)})</span>
                </a>
              )}
              {blocks.map((block, i) =>
                block.type === 'code' ? (
                  <div
                    key={i}
                    className="overflow-hidden rounded-xl border border-black/20 bg-slate-950 text-slate-100 my-1"
                  >
                    <div className="flex items-center justify-between bg-slate-900 px-3 py-1 text-[10px] text-slate-400">
                      <span className="font-mono">{block.lang}</span>
                      <button
                        type="button"
                        onClick={() => void copyText(block.content)}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedCode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-3 text-xs font-mono leading-relaxed">
                      <code>{block.content}</code>
                    </pre>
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
                  className={cn(
                    'mt-1 block rounded-xl border px-3 py-2 text-xs transition-colors',
                    isOwn
                      ? 'border-white/25 bg-black/15 text-teal-50 hover:bg-black/25'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]',
                  )}
                >
                  <p className="font-semibold truncate">
                    {(() => {
                      try {
                        return new URL(firstUrl).hostname;
                      } catch {
                        return 'External Link';
                      }
                    })()}
                  </p>
                  <p className="truncate opacity-80">{firstUrl}</p>
                </a>
              )}
            </div>
          )}

          {/* Timestamp & Status Footer */}
          <div
            className={cn(
              'mt-1 flex items-center justify-end gap-1 text-[10px]',
              isOwn ? 'text-teal-100' : 'text-[var(--text-muted)]',
            )}
          >
            {message.is_pinned && <Pin className="h-2.5 w-2.5" />}
            {isBookmarked && <Bookmark className="h-2.5 w-2.5 fill-current" />}
            {message.edited_at && !isDeleted && <span>edited</span>}
            <span>{formatMessageTime(message.created_at)}</span>
            {isOwn && !isDeleted && (
              isRead ? (
                <CheckCheck className="h-3.5 w-3.5 text-cyan-200" aria-label="Read" />
              ) : isDelivered ? (
                <CheckCheck className="h-3.5 w-3.5 opacity-80" aria-label="Delivered" />
              ) : (
                <Check className="h-3.5 w-3.5 opacity-80" aria-label="Sent" />
              )
            )}
          </div>
        </div>

        {/* Hover Action Toolbar */}
        {!isDeleted && (
          <div className="relative opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setShowPicker((p) => !p)}
              title="React"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              title="Reply"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void copyText(bodyText)}
              title="Copy"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onTogglePin(message)}
              title={message.is_pinned ? 'Unpin' : 'Pin'}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(message.id)}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark'}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Bookmark className={cn('h-3.5 w-3.5', isBookmarked && 'fill-current text-[var(--brand)]')} />
            </button>
            <button
              type="button"
              onClick={() => onForward(message)}
              title="Forward"
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Forward className="h-3.5 w-3.5" />
            </button>
            {isOwn && !message.poll && (
              <button
                type="button"
                onClick={() => onEdit(message)}
                title="Edit"
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                onClick={() => onDelete(message)}
                title="Delete"
                className="rounded-lg p-1 text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}

            {showPicker && (
              <div
                className={cn(
                  'absolute bottom-full mb-1.5 z-20 flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 shadow-md',
                  isOwn ? 'right-0' : 'left-0',
                )}
              >
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onToggleReaction(message.id, emoji);
                      setShowPicker(false);
                    }}
                    className="text-base hover:scale-125 transition-transform cursor-pointer px-0.5"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reaction Pills */}
      {reactionMap.size > 0 && (
        <div className={cn('mt-1 flex flex-wrap gap-1', isOwn ? 'justify-end' : 'justify-start')}>
          {Array.from(reactionMap.entries()).map(([emoji, info]) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onToggleReaction(message.id, emoji)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors cursor-pointer',
                info.mine
                  ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
              )}
            >
              <span>{emoji}</span>
              <span className="tabular-nums font-medium">{info.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
