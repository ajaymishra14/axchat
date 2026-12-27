# AXChat (`com.axchat.app`) — Master Feature Completeness Audit

Payment systems (P2P transfers, wallets, UPI, subscriptions, gateways) are **permanently excluded**.

| Area / Feature | UI | Backend | Database | Security / RLS | Testing | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Username-first registration & login | Yes | Supabase Auth | `users`, `profiles` | Bcrypt + RLS | Verified live RPC | Implemented |
| Email login & optional real-email signup | Yes | Supabase Auth | `auth.users` | RLS | Build passed | Implemented |
| Optional Google OAuth | Yes | Supabase Auth | `auth.users` | Provider secrets in Supabase | Pending Google Console URI | Implemented |
| Password reset email (email accounts) | Yes | Supabase Auth | `auth.users` | Tokenized link | Build passed | Implemented |
| Unique `@username` change & deep link `/chats?u=` | Yes | `change_username`, `find_user_by_username` | `users`, `profiles` | Security definer + block filter | Build passed | Implemented |
| Two-Step Verification (real Supabase TOTP MFA) | Yes | Supabase Auth MFA | `auth.mfa_factors` | RFC-6238 TOTP | Build passed | Implemented |
| Device App Lock (local SHA-256 PIN) | Yes | Web Crypto API | `localStorage` (hash only) | Device-local UI lock | Build passed | Implemented |
| Active session management & remote revoke | Yes | `touch_session` | `user_sessions` | Own-row RLS | Build passed | Implemented |
| Linked Device Pairing Code (5-min TTL) | Yes | PostgREST | `device_link_requests` | Own-row RLS | Build passed | Implemented |
| Self-service account deletion | Yes | `delete_my_account` | Cascading FK | Security definer | Build passed | Implemented |
| 1-to-1 & group real-time messaging | Yes | Realtime + RPCs | `conversations`, `messages` | Member RLS | Build passed | Implemented |
| Group admin management (add/role/remove/invite/leave) | Yes | RPCs (`0006`) | `groups`, `group_members` | Role-checked RPC | Build passed | Implemented |
| Reply, forward, edit, soft-delete, copy | Yes | PostgREST | `messages` | Sender RLS | Build passed | Implemented |
| Pin / Unpin messages | Yes | `toggle_message_pin` RPC | `messages.is_pinned` | Scoped RPC (`0003`) | Build passed | Implemented |
| Per-user bookmarked / starred messages | Yes | PostgREST | `message_bookmarks` | Own-row RLS | Build passed | Implemented |
| Emoji picker + original AXChat sticker pack | Yes | PostgREST | `messages.metadata` | Safe React render | Build passed | Implemented |
| Emoji reactions + quick picker | Yes | Realtime | `message_reactions` | Member RLS | Build passed | Implemented |
| Delivery / Read receipts & typing indicators | Yes | `mark_conversation_read` + broadcast | `message_receipts` | Respects privacy flag | Build passed | Implemented |
| Online presence | Yes | Realtime Presence | — | Auth required | Build passed | Implemented |
| Live in-chat polls & voting | Yes | Realtime | `polls`, `poll_options`, `poll_votes` | Member RLS | Build passed | Implemented |
| Group & community Events + RSVPs | Yes | Realtime | `events`, `event_rsvps` | Member RLS | Build passed | Implemented |
| Shared Conversation Notes | Yes | Realtime | `shared_notes` | Member RLS | Build passed | Implemented |
| Rich text (`*bold*`, `_italic_`, `` `code` ``, fenced blocks) | Yes | Safe React renderer | `messages.body` | No `dangerouslySetInnerHTML` | Build passed | Implemented |
| Disappearing messages timer (`Off`/`24h`/`7d`/`30d`) | Yes | Trigger `on_message_inserted` | `messages.expires_at` | Member RLS | Build passed | Implemented |
| Draft message saving | Yes | LocalStorage | `message_drafts` (schema ready) | Per-user key | Build passed | Implemented |
| Image, Video, Audio, Document sharing (signed URLs) | Yes | Supabase Storage `media` | `attachments` | Conversation-member policy | Build passed | Implemented |
| View-once media (server-enforced open tracking) | Yes | `open_view_once_message` RPC | `view_once_views` | Single-open DB check | Build passed | Implemented |
| Voice message recording (`MediaRecorder`) & playback | Yes | Supabase Storage `media` | `attachments` | Conversation-member policy | Build passed | Implemented |
| Contact card sharing | Yes | PostgREST | `messages.metadata` | Safe render | Build passed | Implemented |
| Explicit-permission Location sharing | Yes | Browser Geolocation | `messages.metadata` | User prompt required | Build passed | Implemented |
| Media gallery, shared files & links drawer | Yes | PostgREST | `attachments`, `messages` | Member RLS | Build passed | Implemented |
| Mute, Archive tab, Wallpaper, Export `.txt`, Clear chat | Yes | RPCs (`0005`) | `conversation_members` | Own-member RLS | Build passed | Implemented |
| 1-to-1 WebRTC Audio & Video calls + Incoming call alert + Screen share + Camera switch + Call link + Signal quality | Yes | `ring_call` / `respond_call` + Realtime | `calls`, `call_participants` | Member RLS (STUN ready; TURN needed for strict NAT) | Build passed | Implemented |
| 24-hour Status (text/image/video, viewers, reactions) | Yes | Supabase Storage `statuses` | `statuses`, `status_views` | Privacy RLS | Build passed | Implemented |
| Public Channels (search, follow, post, reactions, share, delete) | Yes | Realtime + triggers | `channels`, `channel_followers`, `channel_posts`, `channel_post_reactions` | Owner/public RLS | Build passed | Implemented |
| Communities (create, invite code, join by code, open chat) | Yes | `join_by_invite_code` RPC | `groups`, `group_members` | Member RLS | Build passed | Implemented |
| Universal Search (`Cmd/Ctrl+K`) | Yes | `universal_search` RPC | Cross-table | Respects RLS & blocks | Build passed | Implemented |
| Notifications Center + live unread badge + Browser Notification API | Yes | DB triggers + Realtime | `notifications` | Own-row RLS | Build passed | Implemented |
| Report user / message moderation | Yes | PostgREST | `reports` | Own-row insert RLS | Build passed | Implemented |
| Blocked users list & Unblock | Yes | `get_my_blocked_users` RPC | `blocked_users` | Own-row RLS | Build passed | Implemented |
| Storage usage stats & Full Account Backup (JSON) | Yes | `get_my_storage_summary`, `export_my_data` | Cross-table | Own-user only | Build passed | Implemented |
| Accessibility text size & Light/Dark/System themes | Yes | LocalStorage | — | — | Build passed | Implemented |
| PWA offline shell (never caches private data) | Yes | Service worker | — | Static assets only | Verified live | Implemented |
| E2E encryption (Signal / Double Ratchet) | Not started | — | — | Intentionally NOT claimed until audited | Not started | Not started |
| Production TURN relay & Group SFU video calls | Not started | — | — | External infra required | Not started | Not started |
| Native Android/iOS FCM Push & Capacitor build | Plan ready | — | — | See `DEPLOYMENT.md` | Not started | Not started |
| WebAuthn Passkeys provider activation | Status check | Pending Supabase config | — | — | Not started | Not started |
| Opt-in AI summaries / Smart replies / Translation | Not started | — | — | External LLM key + opt-in required | Not started | Not started |
