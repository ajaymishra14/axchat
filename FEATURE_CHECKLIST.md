# AXChat (`com.axchat.app`) — Master Feature Completeness Audit

Payment systems (P2P transfers, wallets, UPI, subscriptions, gateways) are **strictly excluded**.

| Area / Feature | UI | Backend | Database | Security / RLS | Testing | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Username-first registration & login | Yes | Supabase Auth | `users`, `profiles` | Bcrypt + RLS | Verified RPC | Implemented |
| Email login & optional real-email signup | Yes | Supabase Auth | `auth.users` | RLS | Build passed | Implemented |
| Optional Google OAuth | Yes | Supabase Auth | `auth.users` | Provider secrets in Supabase | Pending Google Console URI | Implemented |
| Password reset email (email accounts) | Yes | Supabase Auth | `auth.users` | Tokenized link | Build passed | Implemented |
| Unique `@username` change & deep link `/chats?u=` | Yes | `change_username`, `find_user_by_username` | `users`, `profiles` | Security definer + block filter | Build passed | Implemented |
| Active session management & remote revoke | Yes | `touch_session` | `user_sessions` | Own-row RLS | Build passed | Implemented |
| Self-service account deletion | Yes | `delete_my_account` | Cascading FK | Security definer | Build passed | Implemented |
| 1-to-1 & group real-time messaging | Yes | Realtime + RPCs | `conversations`, `messages` | Member RLS | Build passed | Implemented |
| Reply, forward, edit, soft-delete, copy | Yes | PostgREST | `messages` | Sender RLS | Build passed | Implemented |
| Pin / Unpin messages | Yes | `toggle_message_pin` RPC | `messages.is_pinned` | Scoped RPC (fixed 0003) | Build passed | Implemented |
| Per-user bookmarked / starred messages | Yes | PostgREST | `message_bookmarks` | Own-row RLS | Build passed | Implemented |
| Emoji reactions + quick picker | Yes | Realtime | `message_reactions` | Member RLS | Build passed | Implemented |
| Delivery / Read receipts & typing indicators | Yes | `mark_conversation_read` + broadcast | `message_receipts` | Respects privacy flag | Build passed | Implemented |
| Online presence | Yes | Realtime Presence | — | Auth required | Build passed | Implemented |
| Live in-chat polls & voting | Yes | Realtime | `polls`, `poll_options`, `poll_votes` | Member RLS | Build passed | Implemented |
| Rich text (`*bold*`, `_italic_`, `` `code` ``, fenced blocks) | Yes | Safe React renderer | `messages.body` | No `dangerouslySetInnerHTML` | Build passed | Implemented |
| Disappearing messages timer (`Off`/`24h`/`7d`/`30d`) | Yes | Trigger `on_message_inserted` | `messages.expires_at` | Member RLS | Build passed | Implemented |
| Draft message saving | Yes | LocalStorage | `message_drafts` (schema ready) | Per-user key | Build passed | Implemented |
| Image, Video, Audio, Document sharing (signed URLs) | Yes | Supabase Storage `media` | `attachments` | Conversation-member policy | Build passed | Implemented |
| Voice message recording (`MediaRecorder`) & playback | Yes | Supabase Storage `media` | `attachments` | Conversation-member policy | Build passed | Implemented |
| Explicit-permission Location sharing | Yes | Browser Geolocation | `messages.metadata` | User prompt required | Build passed | Implemented |
| Mute, Archive, Wallpaper, Export `.txt`, Clear chat | Yes | RPCs (`0005`) | `conversation_members` | Own-member RLS | Build passed | Implemented |
| 24-hour Status (text/image/video, viewers, reactions) | Yes | Supabase Storage `statuses` | `statuses`, `status_views` | Privacy RLS | Build passed | Implemented |
| Public Channels & Broadcasting | Yes | Realtime + triggers | `channels`, `channel_followers`, `channel_posts` | Owner/public RLS | Build passed | Implemented |
| Contacts, Discovery, Connection Requests, Block | Yes | `search_users` RPC | `contacts`, `connection_requests`, `blocked_users` | Privacy-safe RPC | Build passed | Implemented |
| Privacy controls (last seen, online, photo, receipts) | Yes | PostgREST | `profiles` | Enforced in RPCs | Build passed | Implemented |
| Light / Dark / System themes & PWA offline shell | Yes | Service worker | — | Never caches private data | Verified live | Implemented |
| Audio & Video calling (WebRTC + TURN) | Not started | Schema ready | `calls`, `call_participants` | Member RLS | Not started | Not started |
| Communities & Events management UI | Not started | Schema ready | `groups`, `group_members` | Member RLS | Not started | Not started |
| E2E encryption (Signal/WebCrypto double ratchet) | Not started | — | — | Not claimed until audited | Not started | Not started |
| Browser Push / FCM Android notifications | Not started | Schema ready | `notifications` | Own-row RLS | Not started | Not started |
| Two-step verification / Passkeys / App lock | Not started | — | `users.two_factor_enabled` | — | Not started | Not started |
| View-once media / Stickers / GIF / Chat lock | Not started | — | — | — | Not started | Not started |
| AI summaries / Smart replies / Translation | Not started | — | — | Opt-in required | Not started | Not started |
