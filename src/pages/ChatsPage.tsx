import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Clock,
  Info,
  MessageSquare,
  Monitor,
  Phone,
  Pin,
  Search,
  UserPlus,
  X,
  Video,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ChatListSidebar } from '../components/chat/ChatListSidebar';
import { MessageBubble } from '../components/chat/MessageBubble';
import { MessageComposer } from '../components/chat/MessageComposer';
import { ChatInfoDrawer } from '../components/chat/ChatInfoDrawer';
import { NewGroupModal } from '../components/chat/NewGroupModal';
import { NewChatByUsernameModal } from '../components/chat/NewChatByUsernameModal';
import { CallModal } from '../components/call/CallModal';
import { ForwardModal } from '../components/chat/ForwardModal';
import { StarredMessagesModal } from '../components/chat/StarredMessagesModal';
import { ReportModal } from '../components/chat/ReportModal';
import { useAuth } from '../contexts/AuthContext';
import { usePresence } from '../hooks/usePresence';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { createSecureRandomToken } from '../lib/auth-helpers';
import { supabase } from '../lib/supabase';
import { fetchProfilesByIds } from '../lib/profiles';
import { primeSignedUrls } from '../lib/signedUrlCache';
import { optimizeImageForUpload } from '../lib/mediaOptimize';
import {
  formatDateDivider,
  formatDisappearingLabel,
  getConversationAvatar,
  getConversationDisplayName,
} from '../lib/messaging';
import { extractErrorMessage, formatRelativeTime } from '../lib/utils';
import type {
  Conversation,
  ConversationMember,
  ConversationSummary,
  MessageReaction,
  MessageReceipt,
  DiscoveredUser,
  AttachmentRecord,
  MessageRecord,
  PollOption,
  PollVote,
  PollWithData,
} from '../types/database';

export function ChatsPage() {
  const { authUser, profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const onlineIds = usePresence(authUser?.id);

  const activeId = searchParams.get('c');
  const deepLinkUsername = searchParams.get('u');

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(() => new Set());
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const [replyTo, setReplyTo] = useState<MessageRecord | null>(null);
  const [editingMessage, setEditingMessage] = useState<MessageRecord | null>(null);
  const [forwardMessage, setForwardMessage] = useState<MessageRecord | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showNewByUsername, setShowNewByUsername] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [showHeaderSearch, setShowHeaderSearch] = useState(false);
  const [headerSearch, setHeaderSearch] = useState("");
  const [msgLimit, setMsgLimit] = useState(60);
  const [hasMoreMsgs, setHasMoreMsgs] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [unreadDividerCount, setUnreadDividerCount] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const refreshTimerRef = useRef<number | null>(null);
  const msgRefreshTimerRef = useRef<number | null>(null);
  const activeMsgIdsRef = useRef<Set<string>>(new Set());
  const activePollIdsRef = useRef<Set<string>>(new Set());
  const [activeCall, setActiveCall] = useState<{ id: string; type: 'audio' | 'video'; peerName: string; isInitiator: boolean; initialScreenShare?: boolean } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{ userId?: string; messageId?: string; label: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const activeSummary = useMemo(
    () => conversations.find((c) => c.conversation.id === activeId) ?? null,
    [conversations, activeId],
  );

  const loadConversations = useCallback(async () => {
    if (!supabase || !authUser) {
      setLoadingConvs(false);
      return;
    }

    const { data: myMemberships, error } = await supabase
      .from('conversation_members')
      .select('*')
      .eq('user_id', authUser.id);

    if (error || !myMemberships || myMemberships.length === 0) {
      if (error) setErrorBanner(error.message);
      setConversations([]);
      setLoadingConvs(false);
      return;
    }

    const convIds = myMemberships.map((m) => m.conversation_id as string);

    const [{ data: convRows }, { data: allMembers }, { data: myContacts }] = await Promise.all([
      supabase
        .from("conversations")
        .select("*")
        .in("id", convIds)
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      supabase
        .from("conversation_members")
        .select("*")
        .in("conversation_id", convIds),
      supabase
        .from("contacts")
        .select("contact_id, nickname")
        .eq("owner_id", authUser.id),
    ]);

    const rawMembers = (allMembers as ConversationMember[] | null) ?? [];
    const profileMap = await fetchProfilesByIds(rawMembers.map((m) => m.user_id));
    const nicknameMap = new Map<string, string>();
    for (const c of (myContacts as Array<{ contact_id: string; nickname: string | null }> | null) ?? []) {
      if (c.nickname?.trim()) nicknameMap.set(c.contact_id, c.nickname.trim());
    }

    const myMap = new Map<string, ConversationMember>();
    for (const m of myMemberships as ConversationMember[]) {
      myMap.set(m.conversation_id, m);
    }

    const membersByConv = new Map<string, ConversationMember[]>();
    for (const m of rawMembers) {
      const prof = profileMap.get(m.user_id);
      const enriched: ConversationMember = {
        ...m,
        profile: prof
          ? {
              ...prof,
              display_name: nicknameMap.get(m.user_id) ?? prof.display_name,
            }
          : undefined,
      };
      const list = membersByConv.get(m.conversation_id) ?? [];
      list.push(enriched);
      membersByConv.set(m.conversation_id, list);
    }

    const summaries: ConversationSummary[] = [];
    for (const conv of (convRows as Conversation[] | null) ?? []) {
      const myMember = myMap.get(conv.id);
      if (!myMember) continue;
      const members = membersByConv.get(conv.id) ?? [];
      const otherMember = conv.type === "direct" ? members.find((m) => m.user_id !== authUser.id) : undefined;
      const otherProfile = otherMember?.user_id ? (profileMap.get(otherMember.user_id) ?? otherMember.profile ?? null) : null;
      const otherNickname = otherMember?.user_id ? (nicknameMap.get(otherMember.user_id) ?? null) : null;
      summaries.push({ conversation: conv, myMember, members, otherProfile, otherNickname });
    }

    setConversations(summaries);
    setLoadingConvs(false);
  }, [authUser]);

  const loadMessages = useCallback(
    async (conversationId: string) => {
      if (!supabase || !authUser) return;
      setLoadingMsgs(true);
      setErrorBanner(null);

      const { data: msgRows, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(msgLimit);

      if (error) {
        setErrorBanner(error.message);
        setMessages([]);
        setLoadingMsgs(false);
        return;
      }

      const descMsgs = (msgRows as MessageRecord[] | null) ?? [];
      setHasMoreMsgs(descMsgs.length >= msgLimit);
      const rawMsgs = [...descMsgs].reverse();
      const msgIds = rawMsgs.map((m) => m.id);

      if (msgIds.length === 0) {
        setMessages([]);
        setLoadingMsgs(false);
        return;
      }

      const [{ data: reactions }, { data: receipts }, { data: bookmarks }, { data: polls }, { data: attachments }] =
        await Promise.all([
          supabase.from('message_reactions').select('*').in('message_id', msgIds),
          supabase.from('message_receipts').select('*').in('message_id', msgIds),
          supabase
            .from('message_bookmarks')
            .select('message_id')
            .eq('user_id', authUser.id)
            .in('message_id', msgIds),
          supabase.from('polls').select('*').in('message_id', msgIds),
          supabase.from('attachments').select('*').in('message_id', msgIds),
        ]);

      const pollIds = ((polls as Array<{ id: string }> | null) ?? []).map((p) => p.id);
      const [{ data: pollOptions }, { data: pollVotes }] = pollIds.length
        ? await Promise.all([
            supabase
              .from('poll_options')
              .select('*')
              .in('poll_id', pollIds)
              .order('sort_order', { ascending: true }),
            supabase.from('poll_votes').select('*').in('poll_id', pollIds),
          ])
        : [{ data: [] }, { data: [] }];

      const pollByMsg = new Map<string, PollWithData>();
      for (const p of (polls as PollWithData[] | null) ?? []) {
        if (!p.message_id) continue;
        pollByMsg.set(p.message_id, {
          ...p,
          options: ((pollOptions as PollOption[] | null) ?? []).filter((o) => o.poll_id === p.id),
          votes: ((pollVotes as PollVote[] | null) ?? []).filter((v) => v.poll_id === p.id),
        });
      }

      const reactionsByMsg = new Map<string, MessageReaction[]>();
      for (const r of (reactions as MessageReaction[] | null) ?? []) {
        const list = reactionsByMsg.get(r.message_id) ?? [];
        list.push(r);
        reactionsByMsg.set(r.message_id, list);
      }

      const attRows = (attachments as AttachmentRecord[] | null) ?? [];
      // Single batched Storage request for ALL media in this conversation!
      void primeSignedUrls(attRows);
      activeMsgIdsRef.current = new Set(msgIds);
      activePollIdsRef.current = new Set(pollIds);

      const attsByMsg = new Map<string, AttachmentRecord[]>();
      for (const a of (attachments as AttachmentRecord[] | null) ?? []) {
        const list = attsByMsg.get(a.message_id) ?? [];
        list.push(a);
        attsByMsg.set(a.message_id, list);
      }

      const receiptsByMsg = new Map<string, MessageReceipt[]>();
      for (const r of (receipts as MessageReceipt[] | null) ?? []) {
        const list = receiptsByMsg.get(r.message_id) ?? [];
        list.push(r);
        receiptsByMsg.set(r.message_id, list);
      }

      setBookmarkedIds(
        new Set(((bookmarks as Array<{ message_id: string }> | null) ?? []).map((b) => b.message_id)),
      );

      setMessages(
        rawMsgs.map((m) => ({
          ...m,
          reactions: reactionsByMsg.get(m.id) ?? [],
          receipts: receiptsByMsg.get(m.id) ?? [],
          poll: pollByMsg.get(m.id) ?? null,
          attachments: attsByMsg.get(m.id) ?? [],
        })),
      );
      setLoadingMsgs(false);

      const lastMsg = rawMsgs[rawMsgs.length - 1];
      if (lastMsg) {
        await supabase.rpc('mark_conversation_read', {
          p_conversation_id: conversationId,
          p_last_message_id: lastMsg.id,
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.conversation.id === conversationId
              ? { ...c, myMember: { ...c.myMember, unread_count: 0 } }
              : c,
          ),
        );
      }
    },
    [authUser, msgLimit],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const startDirectByUserId = useCallback(
    async (otherUserId: string) => {
      if (!supabase) return;
      const { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
        p_other_user_id: otherUserId,
      });
      if (error || !data) {
        setErrorBanner(error?.message ?? "Could not start conversation.");
        return;
      }
      await loadConversations();
      setSearchParams({ c: data as string });
    },
    [loadConversations, setSearchParams],
  );

  // Support shareable /chats?u=<username> links
  useEffect(() => {
    if (!supabase || !authUser || !deepLinkUsername) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc("find_user_by_username", {
        p_username: deepLinkUsername,
      });
      if (cancelled) return;
      const found = ((data as DiscoveredUser[] | null) ?? [])[0];
      if (error) {
        setErrorBanner(error.message);
        return;
      }
      if (!found) {
        setErrorBanner(`No AXChat user found for @${deepLinkUsername.replace(/^@/, "")}.`);
        setSearchParams({});
        return;
      }
      await startDirectByUserId(found.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser, deepLinkUsername, setSearchParams, startDirectByUserId]);

  useEffect(() => {
    setMsgLimit(60);
    setShowHeaderSearch(false);
    setHeaderSearch("");
  }, [activeId]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setReplyTo(null);
      setEditingMessage(null);
      setUnreadDividerCount(0);
      return;
    }
    const cur = conversations.find((c) => c.conversation.id === activeId);
    if (cur && cur.myMember.unread_count > 0) {
      setUnreadDividerCount(cur.myMember.unread_count);
    }
    setReplyTo(null);
    setEditingMessage(null);
    void loadMessages(activeId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, loadMessages]);

  // Auto-resync conversations & active chat on reconnect
  useNetworkStatus(useCallback(() => {
    void loadConversations();
    if (activeId) void loadMessages(activeId);
  }, [activeId, loadConversations, loadMessages]));

  // Global debounced Realtime listener so ANY incoming chat updates sidebar live
  useEffect(() => {
    if (!supabase || !authUser) return;
    const debouncedRefresh = () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = window.setTimeout(() => {
        void loadConversations();
      }, 250);
    };
    const ch = supabase
      .channel(`axchat:global-convs:${authUser.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, debouncedRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members", filter: `user_id=eq.${authUser.id}` }, debouncedRefresh)
      .subscribe();
    return () => {
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
      void supabase?.removeChannel(ch);
    };
  }, [authUser, loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

  // Real-time subscription for active conversation + typing indicator broadcast
  useEffect(() => {
    if (!supabase || !authUser || !activeId) return;

    const scheduleMsgReload = () => {
      if (msgRefreshTimerRef.current) window.clearTimeout(msgRefreshTimerRef.current);
      msgRefreshTimerRef.current = window.setTimeout(() => {
        void loadMessages(activeId);
      }, 300);
    };

    const msgChannel = supabase
      .channel(`axchat:conv:${activeId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${activeId}` },
        () => {
          scheduleMsgReload();
          void loadConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions" },
        (payload) => {
          const mid = ((payload.new as { message_id?: string })?.message_id) ?? ((payload.old as { message_id?: string })?.message_id);
          if (mid && activeMsgIdsRef.current.has(mid)) scheduleMsgReload();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_receipts" },
        (payload) => {
          const mid = ((payload.new as { message_id?: string })?.message_id) ?? ((payload.old as { message_id?: string })?.message_id);
          if (mid && activeMsgIdsRef.current.has(mid)) scheduleMsgReload();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "poll_votes" },
        (payload) => {
          const pid = ((payload.new as { poll_id?: string })?.poll_id) ?? ((payload.old as { poll_id?: string })?.poll_id);
          if (pid && activePollIdsRef.current.has(pid)) scheduleMsgReload();
        },
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const uid = payload?.userId as string | undefined;
        const label = (payload?.displayName as string | undefined) ?? 'Someone';
        if (!uid || uid === authUser.id) return;
        setTypingUsers((prev) => ({ ...prev, [uid]: label }));
        window.setTimeout(() => {
          setTypingUsers((prev) => {
            if (!prev[uid]) return prev;
            const next = { ...prev };
            delete next[uid];
            return next;
          });
        }, 2800);
      })
      .subscribe();

    typingChannelRef.current = msgChannel;

    return () => {
      if (msgRefreshTimerRef.current) window.clearTimeout(msgRefreshTimerRef.current);
      typingChannelRef.current = null;
      void supabase?.removeChannel(msgChannel);
    };
  }, [activeId, authUser, loadConversations, loadMessages]);

  const emitTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    void typingChannelRef.current?.send({
      type: 'broadcast',
      event: 'typing',
      payload: {
        userId: authUser?.id,
        displayName: profile?.display_name ?? profile?.username ?? 'Someone',
      },
    });
  }, [authUser?.id, profile?.display_name, profile?.username]);

  const handleSendAttachment = async (
    file: File,
    messageType: "image" | "video" | "audio" | "voice" | "document",
    durationSeconds?: number,
    isViewOnce = false,
  ) => {
    if (!supabase || !authUser || !activeId) return;
    const optimized = messageType === "image" ? await optimizeImageForUpload(file) : file;
    const safeName = optimized.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${activeId}/${authUser.id}/${Date.now()}-${safeName}`;

    const { error: upErr } = await supabase.storage
      .from("media")
      .upload(path, optimized, { contentType: optimized.type || "application/octet-stream", cacheControl: "31536000" });

    if (upErr) {
      setErrorBanner(upErr.message);
      return;
    }

    const { data: msgRow, error: msgErr } = await supabase
      .from("messages")
      .insert({
        conversation_id: activeId,
        sender_id: authUser.id,
        reply_to_id: replyTo?.id ?? null,
        message_type: messageType,
        is_view_once: isViewOnce,
        body: isViewOnce ? "View-once media" : messageType === "voice" ? "Voice message" : file.name,
      })
      .select("id")
      .single();

    if (msgErr || !msgRow) {
      setErrorBanner(msgErr?.message ?? "Failed to save attachment message.");
      return;
    }

    await supabase.from("attachments").insert({
      message_id: msgRow.id,
      uploader_id: authUser.id,
      storage_bucket: "media",
      storage_path: path,
      file_name: optimized.name,
      mime_type: optimized.type || "application/octet-stream",
      size_bytes: optimized.size,
      duration_seconds: durationSeconds ?? null,
    });

    setReplyTo(null);
    await loadMessages(activeId);
    await loadConversations();
  };

  const handleSendLocation = async () => {
    if (!supabase || !authUser || !activeId) return;
    if (!("geolocation" in navigator)) {
      setErrorBanner("Geolocation is not supported in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        await supabase!.from("messages").insert({
          conversation_id: activeId,
          sender_id: authUser.id,
          message_type: "text",
          body: "Shared current location",
          metadata: { lat: latitude, lng: longitude },
        });
        await loadMessages(activeId);
        await loadConversations();
      },
      () => setErrorBanner("Location permission denied."),
    );
  };

  const handleToggleArchive = async () => {
    if (!supabase || !activeId) return;
    await supabase.rpc("toggle_chat_archive", { p_conversation_id: activeId });
    await loadConversations();
  };

  const handleToggleMute = async () => {
    if (!supabase || !activeId || !activeSummary) return;
    const isMuted = Boolean(activeSummary.myMember.muted_until && new Date(activeSummary.myMember.muted_until) > new Date());
    await supabase.rpc("set_chat_mute", { p_conversation_id: activeId, p_minutes: isMuted ? 0 : 1440 });
    await loadConversations();
  };

  const handleUpdateWallpaper = async (wp: string) => {
    if (!supabase || !activeId) return;
    await supabase.rpc("update_chat_wallpaper", { p_conversation_id: activeId, p_wallpaper: wp });
    await loadConversations();
  };

  const handleExportChat = () => {
    if (!activeSummary) return;
    const lines = messages
      .filter((m) => !m.deleted_at)
      .map((m) => `[${new Date(m.created_at).toLocaleString()}] ${memberNameMap.get(m.sender_id) ?? "User"}: ${m.body ?? ""}`);
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `axchat-${getConversationDisplayName(activeSummary).replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearChat = async () => {
    if (!supabase || !activeId) return;
    await supabase.rpc("clear_chat_for_me", { p_conversation_id: activeId });
    setMessages([]);
    await loadConversations();
  };

  const startCall = async (type: "audio" | "video", initialScreenShare = false) => {
    if (!supabase || !authUser || !activeSummary) return;
    const { data, error } = await supabase.rpc("ring_call", {
      p_conversation_id: activeSummary.conversation.id,
      p_call_type: type,
    });
    if (error || !data) {
      setErrorBanner(error?.message ?? "Could not start call.");
      return;
    }
    setActiveCall({
      id: data as string,
      type,
      peerName: getConversationDisplayName(activeSummary),
      isInitiator: true,
      initialScreenShare,
    });
  };

  const handleSendText = async (body: string, metadata?: Record<string, unknown>) => {
    if (!supabase || !authUser || !activeId) return;
    const tempId = `temp-${createSecureRandomToken()}`;
    const optimistic: MessageRecord = {
      id: tempId,
      conversation_id: activeId,
      sender_id: authUser.id,
      reply_to_id: replyTo?.id ?? null,
      forwarded_from_id: null,
      message_type: "text",
      body,
      metadata: metadata ?? {},
      is_pinned: false,
      is_starred: false,
      edited_at: null,
      deleted_at: null,
      expires_at: null,
      mentions: [],
      created_at: new Date().toISOString(),
      reactions: [],
      receipts: [],
      attachments: [],
    };
    setMessages((prev) => [...prev, optimistic]);
    const prevReply = replyTo;
    setReplyTo(null);

    const { error } = await supabase.from("messages").insert({
      conversation_id: activeId,
      sender_id: authUser.id,
      reply_to_id: prevReply?.id ?? null,
      message_type: "text",
      body,
      metadata: metadata ?? {},
    });
    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyTo(prevReply);
      setErrorBanner(error.message);
      return;
    }
    await loadMessages(activeId);
    await loadConversations();
  };

  const handleSaveEdit = async (messageId: string, newBody: string) => {
    if (!supabase || !activeId) return;
    const { error } = await supabase
      .from('messages')
      .update({ body: newBody, edited_at: new Date().toISOString() })
      .eq('id', messageId);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setEditingMessage(null);
    await loadMessages(activeId);
  };

  const handleDelete = async (msg: MessageRecord) => {
    if (!supabase || !activeId) return;
    const { error } = await supabase
      .from('messages')
      .update({ deleted_at: new Date().toISOString(), body: null })
      .eq('id', msg.id);
    if (error) setErrorBanner(error.message);
    else await loadMessages(activeId);
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!supabase || !authUser || !activeId) return;
    const msg = messages.find((m) => m.id === messageId);
    const existing = msg?.reactions?.find((r) => r.user_id === authUser.id && r.emoji === emoji);
    if (existing) {
      await supabase.from('message_reactions').delete().eq('id', existing.id);
    } else {
      await supabase.from('message_reactions').insert({
        message_id: messageId,
        user_id: authUser.id,
        emoji,
      });
    }
    await loadMessages(activeId);
  };

  const handleTogglePin = async (msg: MessageRecord) => {
    if (!supabase || !activeId) return;
    const { error } = await supabase.rpc("toggle_message_pin", {
      p_message_id: msg.id,
    });
    if (error) setErrorBanner(error.message);
    else await loadMessages(activeId);
  };

  const handleToggleBookmark = async (messageId: string) => {
    if (!supabase || !authUser) return;
    if (bookmarkedIds.has(messageId)) {
      await supabase
        .from('message_bookmarks')
        .delete()
        .eq('user_id', authUser.id)
        .eq('message_id', messageId);
      setBookmarkedIds((prev) => {
        const next = new Set(prev);
        next.delete(messageId);
        return next;
      });
    } else {
      await supabase.from('message_bookmarks').insert({
        user_id: authUser.id,
        message_id: messageId,
      });
      setBookmarkedIds((prev) => new Set(prev).add(messageId));
    }
  };

  const handleForwardTo = async (targetConversationId: string, msg: MessageRecord) => {
    if (!supabase || !authUser) return;
    const { error } = await supabase.from('messages').insert({
      conversation_id: targetConversationId,
      sender_id: authUser.id,
      forwarded_from_id: msg.id,
      message_type: 'text',
      body: msg.body,
    });
    setForwardMessage(null);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    setSearchParams({ c: targetConversationId });
    await loadConversations();
  };

  const handleCreatePoll = async (question: string, options: string[], allowMultiple: boolean) => {
    if (!supabase || !authUser || !activeId) return;
    try {
      const { data: msgRow, error: msgErr } = await supabase
        .from('messages')
        .insert({
          conversation_id: activeId,
          sender_id: authUser.id,
          message_type: 'text',
          body: `Poll: ${question}`,
        })
        .select('id')
        .single();

      if (msgErr || !msgRow) {
        setErrorBanner(msgErr?.message ?? 'Failed to post poll.');
        return;
      }

      const { data: pollRow, error: pollErr } = await supabase
        .from('polls')
        .insert({
          conversation_id: activeId,
          message_id: msgRow.id,
          creator_id: authUser.id,
          question,
          allow_multiple: allowMultiple,
        })
        .select('id')
        .single();

      if (pollErr || !pollRow) {
        setErrorBanner(pollErr?.message ?? 'Failed to save poll.');
        return;
      }

      await supabase.from('poll_options').insert(
        options.map((opt, idx) => ({
          poll_id: pollRow.id,
          option_text: opt,
          sort_order: idx,
        })),
      );

      await loadMessages(activeId);
    } catch (err) {
      setErrorBanner(extractErrorMessage(err));
    }
  };

  const handleVotePoll = async (poll: PollWithData, optionId: string) => {
    if (!supabase || !authUser || !activeId) return;
    const existing = poll.votes.find((v) => v.user_id === authUser.id && v.option_id === optionId);
    if (existing) {
      await supabase.from('poll_votes').delete().eq('id', existing.id);
    } else {
      if (!poll.allow_multiple) {
        await supabase
          .from('poll_votes')
          .delete()
          .eq('poll_id', poll.id)
          .eq('user_id', authUser.id);
      }
      await supabase.from('poll_votes').insert({
        poll_id: poll.id,
        option_id: optionId,
        user_id: authUser.id,
      });
    }
    await loadMessages(activeId);
  };

  const handleUpdateDisappearing = async (seconds: number | null) => {
    if (!supabase || !activeId) return;
    const { error } = await supabase
      .from('conversations')
      .update({ disappearing_seconds: seconds })
      .eq('id', activeId);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    await loadConversations();
  };

  const jumpToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-[var(--brand)]', 'rounded-2xl');
      window.setTimeout(() => {
        el.classList.remove('ring-2', 'ring-[var(--brand)]', 'rounded-2xl');
      }, 1500);
    }
  };

  const messageById = useMemo(() => {
    const map = new Map<string, MessageRecord>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of activeSummary?.members ?? []) {
      map.set(m.user_id, m.profile?.display_name ?? m.profile?.username ?? 'Member');
    }
    return map;
  }, [activeSummary]);

  const pinnedBannerMsg = useMemo(
    () => [...messages].reverse().find((m) => m.is_pinned && !m.deleted_at) ?? null,
    [messages],
  );

  const typingList = Object.values(typingUsers);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)]">
      {/* Left Conversation List (hidden on mobile when a chat is open) */}
      <div
        className={`${
          activeId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-84 shrink-0 flex-col border-r border-[var(--border-subtle)]`}
      >
        <ChatListSidebar
          conversations={conversations}
          activeId={activeId}
          onlineIds={onlineIds}
          loading={loadingConvs}
          onSelect={(id) => setSearchParams({ c: id })}
          onNewGroup={() => setShowNewGroup(true)}
          onFindUsers={() => setShowNewByUsername(true)}
          onOpenStarred={() => setShowStarred(true)}
          onTogglePinChat={async (cid) => {
            await supabase?.rpc("toggle_chat_pin", { p_conversation_id: cid });
            await loadConversations();
          }}
          onToggleMuteChat={async (cid, muted) => {
            await supabase?.rpc("set_chat_mute", { p_conversation_id: cid, p_minutes: muted ? 0 : 1440 });
            await loadConversations();
          }}
          onToggleArchiveChat={async (cid) => {
            await supabase?.rpc("toggle_chat_archive", { p_conversation_id: cid });
            await loadConversations();
          }}
          onToggleUnreadChat={async (cid, hasUnread) => {
            if (hasUnread) await supabase?.rpc("mark_conversation_read", { p_conversation_id: cid });
            else await supabase?.rpc("mark_conversation_unread", { p_conversation_id: cid });
            await loadConversations();
          }}
        />
      </div>

      {/* Center Active Conversation */}
      <div className={`${activeId ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 flex-col`}>
        {!activeSummary ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<MessageSquare className="h-7 w-7" />}
              title="Select a conversation"
              description="Choose an existing chat on the left, find someone by username, or create a group conversation."
              action={
                <div className="flex gap-2">
                  <Button onClick={() => setShowNewByUsername(true)} icon={<UserPlus className="h-4 w-4" />}>
                    Message by @username
                  </Button>
                  <Button variant="secondary" onClick={() => setShowNewGroup(true)}>
                    New Group
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-5">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="md:hidden rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <Avatar
                  name={getConversationDisplayName(activeSummary)}
                  src={getConversationAvatar(activeSummary)}
                  online={
                    activeSummary.conversation.type === 'direct' &&
                    Boolean(activeSummary.otherProfile?.id && onlineIds.has(activeSummary.otherProfile.id))
                  }
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {getConversationDisplayName(activeSummary)}
                  </p>
                  <p className="truncate text-xs text-[var(--text-muted)]">
                    {typingList.length > 0 ? (
                      <span className="text-[var(--brand)] font-medium inline-flex items-center gap-1">
                        {typingList.join(", ")} typing
                        <span className="inline-flex gap-0.5"><span className="h-1 w-1 rounded-full bg-[var(--brand)] animate-bounce" /><span className="h-1 w-1 rounded-full bg-[var(--brand)] animate-bounce [animation-delay:120ms]" /><span className="h-1 w-1 rounded-full bg-[var(--brand)] animate-bounce [animation-delay:240ms]" /></span>
                      </span>
                    ) : activeSummary.conversation.type === "direct" ? (
                      activeSummary.otherProfile?.id && onlineIds.has(activeSummary.otherProfile.id)
                        ? "Online"
                        : `Last seen ${formatRelativeTime(activeSummary.otherProfile?.last_seen_at)}`
                    ) : (
                      activeSummary.members
                        .slice(0, 4)
                        .map((m) => m.profile?.display_name ?? m.profile?.username ?? "Member")
                        .join(", ") + (activeSummary.members.length > 4 ? ` +${activeSummary.members.length - 4}` : "")
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeSummary.conversation.disappearing_seconds && (
                  <span
                    title={`Disappearing messages: ${formatDisappearingLabel(activeSummary.conversation.disappearing_seconds)}`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--brand-soft-text)]"
                  >
                    <Clock className="h-3 w-3" />
                    {formatDisappearingLabel(activeSummary.conversation.disappearing_seconds)}
                  </span>
                )}
                <Button
                  variant={showHeaderSearch ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => { setShowHeaderSearch((p) => !p); setHeaderSearch(""); }}
                  aria-label="Search messages"
                  title="Search in chat"
                  icon={<Search className="h-4 w-4" />}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void startCall("audio")}
                  aria-label="Audio call"
                  title="Audio call"
                  icon={<Phone className="h-4 w-4" />}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void startCall("video")}
                  aria-label="Video call"
                  title="Video call"
                  icon={<Video className="h-4 w-4" />}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void startCall("video", true)}
                  aria-label="Share screen"
                  title="Start call with screen sharing"
                  icon={<Monitor className="h-4 w-4" />}
                />
                <Button
                  variant={showInfo ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setShowInfo((p) => !p)}
                  aria-label="Toggle chat info"
                  icon={<Info className="h-4 w-4" />}
                >
                  <span className="hidden sm:inline">Info</span>
                </Button>
              </div>
            </header>

            {showHeaderSearch && (
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2">
                <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={headerSearch}
                  onChange={(e) => setHeaderSearch(e.target.value)}
                  placeholder="Filter messages in this chat..."
                  className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button type="button" onClick={() => { setShowHeaderSearch(false); setHeaderSearch(""); }} className="text-[var(--text-muted)] cursor-pointer"><X className="h-4 w-4" /></button>
              </div>
            )}

            {pinnedBannerMsg && (
              <button
                type="button"
                onClick={() => jumpToMessage(pinnedBannerMsg.id)}
                className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-4 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
                <span className="font-semibold text-[var(--brand)] shrink-0">Pinned:</span>
                <span className="truncate">{pinnedBannerMsg.body}</span>
              </button>
            )}

            {errorBanner && (
              <div className="bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)] flex items-center justify-between">
                <span>{errorBanner}</span>
                <button type="button" onClick={() => setErrorBanner(null)} className="underline cursor-pointer">
                  Dismiss
                </button>
              </div>
            )}

            {/* Message Thread */}
            <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              ref={scrollContainerRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                setShowScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
              }}
              className={`flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 ${
      activeSummary.myMember.wallpaper === "teal" ? "bg-teal-950/10" :
      activeSummary.myMember.wallpaper === "slate" ? "bg-slate-900/15" :
      activeSummary.myMember.wallpaper === "sand" ? "bg-amber-100/30 dark:bg-amber-950/15" :
      activeSummary.myMember.wallpaper === "midnight" ? "bg-slate-950/85 text-white" : ""
    }`}>
              {loadingMsgs ? (
                <p className="py-12 text-center text-sm text-[var(--text-muted)]">Loading messages...</p>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center space-y-1">
                  <p className="text-sm font-medium text-[var(--text-primary)]">No messages yet</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Send the first message below. Supports *bold*, _italic_, `code`, code blocks, and polls.
                  </p>
                </div>
              ) : (
                <>
                  {hasMoreMsgs && !headerSearch.trim() && (
                    <div className="flex justify-center pb-2">
                      <Button variant="secondary" size="sm" onClick={() => setMsgLimit((l) => l + 60)}>
                        Load earlier messages
                      </Button>
                    </div>
                  )}
                  {messages
                    .filter((m) => !activeSummary.myMember.cleared_at || new Date(m.created_at) > new Date(activeSummary.myMember.cleared_at))
                    .filter((m) => !headerSearch.trim() || (m.body ?? "").toLowerCase().includes(headerSearch.trim().toLowerCase()))
                    .map((msg, idx, visibleArr) => {
                      const isFirstUnread = unreadDividerCount > 0 && idx === Math.max(0, visibleArr.length - unreadDividerCount);
                  const prev = visibleArr[idx - 1];
                  const curDate = formatDateDivider(msg.created_at);
                  const prevDate = prev ? formatDateDivider(prev.created_at) : null;
                  const showDivider = curDate !== prevDate;
                  const isOwn = msg.sender_id === authUser?.id;

                  return (
                    <div key={msg.id} className="space-y-2">
                      {isFirstUnread && (
                        <div className="my-3 flex items-center gap-2">
                          <div className="flex-1 h-px bg-[var(--brand)]/40" />
                          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--brand-soft-text)]">
                            {unreadDividerCount} new message{unreadDividerCount === 1 ? "" : "s"}
                          </span>
                          <div className="flex-1 h-px bg-[var(--brand)]/40" />
                        </div>
                      )}
                      {showDivider && (
                        <div className="my-3 flex justify-center">
                          <span className="rounded-full bg-[var(--bg-surface-muted)] px-3 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                            {curDate}
                          </span>
                        </div>
                      )}
                      <MessageBubble
                        message={msg}
                        isOwn={isOwn}
                        showSenderName={activeSummary.conversation.type !== 'direct'}
                        senderName={memberNameMap.get(msg.sender_id) ?? 'Member'}
                        replyTarget={msg.reply_to_id ? messageById.get(msg.reply_to_id) ?? null : null}
                        currentUserId={authUser?.id ?? ''}
                        isBookmarked={bookmarkedIds.has(msg.id)}
                        onReply={(m) => {
                          setEditingMessage(null);
                          setReplyTo(m);
                        }}
                        onEdit={(m) => {
                          setReplyTo(null);
                          setEditingMessage(m);
                        }}
                        onDelete={(m) => void handleDelete(m)}
                        onToggleReaction={(id, emoji) => void handleToggleReaction(id, emoji)}
                        onTogglePin={(m) => void handleTogglePin(m)}
                        onToggleBookmark={(id) => void handleToggleBookmark(id)}
                        onForward={(m) => setForwardMessage(m)}
                        onReport={(m) => setReportTarget({ userId: m.sender_id, messageId: m.id, label: 'message' })}
                        onVotePoll={(poll, optId) => void handleVotePoll(poll, optId)}
                        onJumpToMessage={jumpToMessage}
                      />
                    </div>
                  );
                })}</>
              )}
              <div ref={messagesEndRef} />
            </div>
            {showScrollDown && (
              <button
                type="button"
                aria-label="Scroll to latest message"
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                className="absolute bottom-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-lg hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <ChevronDown className="h-5 w-5" />
              </button>
            )}
            </div>

            {authUser && activeId && (
              <MessageComposer
                userId={authUser.id}
                conversationId={activeId}
                replyTo={replyTo}
                editingMessage={editingMessage}
                onCancelContext={() => {
                  setReplyTo(null);
                  setEditingMessage(null);
                }}
                onSendText={handleSendText}
                onSaveEdit={handleSaveEdit}
                onCreatePoll={handleCreatePoll}
                onSendAttachment={handleSendAttachment}
                onSendLocation={handleSendLocation}
                onTyping={emitTyping}
              />
            )}
          </>
        )}
      </div>

      {/* Right Chat Info Drawer */}
      {showInfo && activeSummary && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30 lg:static lg:bg-transparent">
          <div className="h-full w-full max-w-sm lg:w-auto">
            <ChatInfoDrawer
              currentUserId={authUser?.id ?? ""}
              summary={activeSummary}
              messages={messages}
              bookmarkedIds={bookmarkedIds}
              onlineIds={onlineIds}
              onClose={() => setShowInfo(false)}
              onJumpToMessage={(id) => {
                setShowInfo(false);
                window.setTimeout(() => jumpToMessage(id), 80);
              }}
              onUpdateDisappearing={handleUpdateDisappearing}
              onToggleArchive={handleToggleArchive}
              onToggleMute={handleToggleMute}
              onUpdateWallpaper={handleUpdateWallpaper}
              onExportChat={handleExportChat}
              onClearChat={handleClearChat}
              onRefreshConversations={loadConversations}
              onLeaveConversation={async () => {
                if (!supabase || !authUser || !activeId) return;
                await supabase.rpc("remove_group_member", { p_conversation_id: activeId, p_user_id: authUser.id });
                setShowInfo(false);
                setSearchParams({});
                await loadConversations();
              }}
              onReportUser={(userId, label) => setReportTarget({ userId, label })}
              onStartCall={(type, share) => { setShowInfo(false); void startCall(type, share); }}
            />
          </div>
        </div>
      )}

      {showStarred && (
        <StarredMessagesModal
          onClose={() => setShowStarred(false)}
          onOpenChat={(cid, mid) => {
            setSearchParams({ c: cid });
            window.setTimeout(() => jumpToMessage(mid), 400);
          }}
        />
      )}

      {showNewByUsername && (
        <NewChatByUsernameModal
          onClose={() => setShowNewByUsername(false)}
          onStartChat={async (user) => {
            setShowNewByUsername(false);
            await startDirectByUserId(user.id);
          }}
        />
      )}

      {showNewGroup && authUser && (
        <NewGroupModal
          userId={authUser.id}
          onClose={() => setShowNewGroup(false)}
          onCreated={(convId) => {
            setShowNewGroup(false);
            void loadConversations().then(() => setSearchParams({ c: convId }));
          }}
        />
      )}

      {activeCall && (
        <CallModal
          callId={activeCall.id}
          peerName={activeCall.peerName}
          callType={activeCall.type}
          isInitiator={activeCall.isInitiator}
          initialScreenShare={activeCall.initialScreenShare}
          onClose={() => setActiveCall(null)}
        />
      )}

      {reportTarget && authUser && (
        <ReportModal
          reporterId={authUser.id}
          reportedUserId={reportTarget.userId}
          reportedMessageId={reportTarget.messageId}
          targetLabel={reportTarget.label}
          onClose={() => setReportTarget(null)}
          onSubmitted={() => {
            setReportTarget(null);
            setErrorBanner("Report submitted for moderation review.");
          }}
        />
      )}

      {forwardMessage && (
        <ForwardModal
          message={forwardMessage}
          conversations={conversations}
          onClose={() => setForwardMessage(null)}
          onForwardTo={handleForwardTo}
        />
      )}
    </div>
  );
}
