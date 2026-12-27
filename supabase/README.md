# AXChat Supabase Setup

Migrations applied in order on `axchat` (`tabopjmtjxuajxrvmwmg`, `eu-west-1`):
1. `migrations/0001_axchat_schema.sql` (base 20 tables, RLS, storage buckets, auth RPCs)
2. `migrations/0002_axchat_messaging_upgrade.sql` (bookmarks, polls, drafts, disappearing timer, direct/group RPCs, read receipts, Realtime)
3. `migrations/0003_axchat_security_hardening.sql` (scoped `toggle_message_pin` RPC + revoke direct `anon` access)
4. `migrations/0004_axchat_username_communication.sql` (`change_username` + `find_user_by_username` RPCs)
5. `migrations/0005_axchat_whatsapp_parity.sql` (conversation media storage policies, chat management RPCs, Channels)
6. `migrations/0006_axchat_remaining_features.sql` (view-once media, events/RSVPs, shared notes, channel reactions, device link codes, `ring_call`/`respond_call`, notification triggers, group admin RPCs, blocked users, storage summary, universal search, data export)

In **Authentication → Providers → Email**:
- Disable **Confirm email** for instant username-based registration.
- Enable **MFA / TOTP** under **Authentication → Multi-Factor** for Two-Step Verification.

Copy your project URL and **publishable** key into `.env.local` (never put secret/`service_role` keys in the frontend).
