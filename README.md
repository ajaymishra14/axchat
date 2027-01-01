# AXChat (`com.axchat.app`)

Independent, privacy-first real-time messaging and communication platform built with **React**, **TypeScript**, **Vite**, **Tailwind CSS v4**, and **Supabase** (PostgreSQL + Auth + Storage + Realtime).

**Live Production URL:** https://axchat-two.vercel.app  
**GitHub Repository:** https://github.com/ajaymishra14/axchat  
**Payment Exclusion:** AXChat permanently excludes all payment features (no UPI, wallets, bank transfers, gateways, or subscriptions).

## Key Features Implemented
- **Username-First Authentication:** The app's registration and sign-in screens use a unique username and password, with three optional password-memory hints, username discovery, self-service username changes, active-session revocation, and account deletion. Supabase Auth still stores an internal email identity; legacy email/password identities are resolved server-side by the username-auth Edge Function.
- **Real-Time Messaging Engine:** 1-to-1 and group chats, Supabase Realtime sync, online presence, typing indicators, delivery/read receipts, replies, forwards, edits, soft deletes, emoji reactions, pin/unpin (via hardened RPC), per-user bookmarks, live in-chat polls, safe rich text + fenced code blocks with copy button, disappearing messages, and local drafts.
- **Media, Voice & Location:** Image, video, audio, and document uploads (up to 50 MB) via Supabase Storage with signed URLs, real `MediaRecorder` voice message recording & playback, and explicit-permission location sharing.
- **Chat Management:** Per-chat mute/unmute, archive/unarchive, wallpapers, `.txt` export, and clear chat for me.
- **WebRTC Audio & Video Calling:** 1-to-1 audio & video call UI using `RTCPeerConnection` + Supabase Realtime Broadcast signaling + PostgreSQL call history. (Production symmetric-NAT traversal requires configuring a TURN server.)
- **24-Hour Status / Stories:** Text status (color palette), image/video uploads, audience privacy (`everyone` / `contacts`), viewer list, reactions, and delete own status.
- **Public Channels & Communities:** Create/discover/follow public broadcast channels, publish updates, create communities with invite codes, and jump straight into community chats.
- **Privacy, Settings & PWA:** Light/dark/system themes, last-seen/online/avatar/read-receipt visibility controls, user blocking, static-shell PWA service worker (never caches private messages), strict CSP/HSTS headers, and Android readiness plan (`com.axchat.app`).

## Current Security Status

AXChat does **not** currently provide end-to-end encryption or encrypted local conversation storage. Message text and some previews/notification text are stored in Supabase PostgreSQL, and uploaded media is stored in Supabase Storage. WebRTC call transport is encrypted by WebRTC, but call media has no additional application-layer encryption. Do not treat the current app as a production-ready private messenger.

Password hints are stored separately from password hashes and are not used to authenticate, reset passwords, or recover accounts. They are retrievable by anyone who knows a username and are readable by the Supabase service; do not put secrets or identifying information in them. The app's username-only UI does not disable direct email/password access to legacy Supabase Auth identities. Legacy accounts without an existing password (for example, OAuth-only accounts) need a separately designed, user-authorized migration before they can use username/password sign-in.

Supabase Auth continues to own password hashing and session issuance; the app does not implement Argon2id itself. Do not describe this username-first flow as a replacement for the provider's email-based authentication model.

## Database Migrations (`supabase/migrations/`)
Apply in order:
1. `0001_axchat_schema.sql` — core tables, RLS, storage buckets, auth RPCs
2. `0002_axchat_messaging_upgrade.sql` — bookmarks, polls, drafts, disappearing timer, direct/group RPCs, Realtime publication
3. `0003_axchat_security_hardening.sql` — scoped `toggle_message_pin` RPC and revoke direct `anon` access
4. `0004_axchat_username_communication.sql` — username change and lookup RPCs
5. `0005_axchat_whatsapp_parity.sql` — media policies, chat management RPCs, statuses and Channels
6. `0006_axchat_remaining_features.sql` — view-once media, calls, groups, reports and account features
7. `0007_axchat_stability_and_whatsapp_polish.sql` — indexes and starred-message retrieval
8. `0008_axchat_traffic_and_scale.sql` — indexes, database rate limits and cleanup
9. `0009_axchat_rls_policy_hardening.sql` — immutable message routing, sender-only edits, removal of the legacy member-wide update policy, and membership/audience checks for related rows and status media
10. `0010_axchat_username_auth_and_password_hints.sql` — private optional password hints, service-only rate-limit counters, and restricted direct username-availability RPC access

The username/password flow also requires deploying `supabase/functions/username-auth`. See `supabase/README.md` for required Edge Function secrets, CORS configuration, provider limitations, and a safe legacy-account rollout. No migration has been applied to production by this repository change.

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
