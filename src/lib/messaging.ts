import type { ConversationSummary } from '../types/database';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

export const DISAPPEARING_OPTIONS = [
  { label: 'Off', seconds: null },
  { label: '24 hours', seconds: 86400 },
  { label: '7 days', seconds: 604800 },
  { label: '30 days', seconds: 2592000 },
] as const;

export function getConversationDisplayName(summary: ConversationSummary): string {
  if (summary.conversation.type === "direct") {
    const saved = summary.otherNickname?.trim();
    if (saved) return saved;
    const display = summary.otherProfile?.display_name?.trim();
    if (display) return display;
    const uname = summary.otherProfile?.username?.trim();
    if (uname) return `@${uname}`;
    const title = summary.conversation.title?.trim();
    if (title) return title;
    return "Contact";
  }
  return summary.conversation.title?.trim() || "Untitled Group";
}

export function getConversationAvatar(summary: ConversationSummary): string | null {
  if (summary.conversation.type === 'direct') {
    return summary.otherProfile?.avatar_url ?? null;
  }
  return summary.conversation.avatar_url ?? null;
}

export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return 'Yesterday';

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatListTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86400000);
  if (diffDays === 0) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export interface ParsedBlock {
  type: 'text' | 'code';
  content: string;
  lang?: string;
}

/**
 * Splits message body into plain text and fenced ```code``` blocks
 * without using dangerouslySetInnerHTML.
 */
export function parseMessageBlocks(body: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(body)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({ type: 'text', content: body.slice(lastIndex, match.index) });
    }
    blocks.push({
      type: 'code',
      lang: match[1] || 'code',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < body.length) {
    blocks.push({ type: 'text', content: body.slice(lastIndex) });
  }

  return blocks.length > 0 ? blocks : [{ type: 'text', content: body }];
}

export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"')]+/i);
  return match ? match[0] : null;
}

export function getDraftStorageKey(userId: string, conversationId: string): string {
  return `axchat.draft.${userId}.${conversationId}`;
}

export function loadLocalDraft(userId: string, conversationId: string): string {
  try {
    return localStorage.getItem(getDraftStorageKey(userId, conversationId)) ?? '';
  } catch {
    return '';
  }
}

export function saveLocalDraft(userId: string, conversationId: string, body: string): void {
  try {
    const key = getDraftStorageKey(userId, conversationId);
    if (!body) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, body);
    }
  } catch {
    // ignore storage errors
  }
}

export function formatDisappearingLabel(seconds: number | null): string {
  if (!seconds) return 'Off';
  if (seconds === 86400) return '24 hours';
  if (seconds === 604800) return '7 days';
  if (seconds === 2592000) return '30 days';
  const hours = Math.round(seconds / 3600);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}
