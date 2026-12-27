# AXChat (`com.axchat.app`)

Independent, privacy-first real-time messaging and communication platform built with **React**, **TypeScript**, **Vite**, **Tailwind CSS v4**, and **Supabase** (PostgreSQL + Auth + Storage + Realtime).

**Live Production URL:** https://axchat-two.vercel.app  
**GitHub Repository:** https://github.com/ajaymishra14/axchat  
**Payment Exclusion:** AXChat permanently excludes all payment features (no UPI, wallets, bank transfers, gateways, or subscriptions).

## Key Features Implemented
- **Username & Email Authentication:** Register with unique `@username` (no mandatory phone number), optional real email login, optional Google OAuth, password reset emails, self-service username rename, shareable direct chat link (`/chats?u=<username>`), active session revocation, and self-service account deletion.
- **Real-Time Messaging Engine:** 1-to-1 and group chats, Supabase Realtime sync, online presence, typing indicators, delivery/read receipts, replies, forwards, edits, soft deletes, emoji reactions, pin/unpin (via hardened RPC), per-user bookmarks, live in-chat polls, safe rich text + fenced code blocks with copy button, disappearing messages, and local drafts.
- **Media, Voice & Location:** Image, video, audio, and document uploads (up to 50 MB) via Supabase Storage with signed URLs, real `MediaRecorder` voice message recording & playback, and explicit-permission location sharing.
- **Chat Management:** Per-chat mute/unmute, archive/unarchive, wallpapers, `.txt` export, and clear chat for me.
- **WebRTC Audio & Video Calling:** 1-to-1 audio & video call UI using `RTCPeerConnection` + Supabase Realtime Broadcast signaling + PostgreSQL call history. (Production symmetric-NAT traversal requires configuring a TURN server.)
- **24-Hour Status / Stories:** Text status (color palette), image/video uploads, audience privacy (`everyone` / `contacts`), viewer list, reactions, and delete own status.
- **Public Channels & Communities:** Create/discover/follow public broadcast channels, publish updates, create communities with invite codes, and jump straight into community chats.
- **Privacy, Settings & PWA:** Light/dark/system themes, last-seen/online/avatar/read-receipt visibility controls, user blocking, static-shell PWA service worker (never caches private messages), strict CSP/HSTS headers, and Android readiness plan (`com.axchat.app`).

## Database Migrations (`supabase/migrations/`)
Apply in order:
1. `0001_axchat_schema.sql` — 20 core tables, RLS, storage buckets, auth RPCs
2. `0002_axchat_messaging_upgrade.sql` — bookmarks, polls, drafts, disappearing timer, direct/group RPCs, Realtime publication
3. `0003_axchat_security_hardening.sql` — scoped `toggle_message_pin` RPC & revoke direct `anon` access
4. `0004_axchat_username_communication.sql` — `change_username` & `find_user_by_username` RPCs
5. `0005_axchat_whatsapp_parity.sql` — conversation media storage policies, chat management RPCs, public Channels schema

## Local Development
```bash
npm install
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (publishable key only)
npm run dev
```

## Build & Verify
```bash
npm run typecheck && npm run build
```

See [FEATURE_CHECKLIST.md](./FEATURE_CHECKLIST.md) for the complete status audit and [DEPLOYMENT.md](./DEPLOYMENT.md) for deployment/Android details.
