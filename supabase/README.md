# AXChat Supabase Setup

Migration history in this repository (apply in numeric order to a new project; verify the production migration ledger before applying):
1. `migrations/0001_axchat_schema.sql` (base 20 tables, RLS, storage buckets, auth RPCs)
2. `migrations/0002_axchat_messaging_upgrade.sql` (bookmarks, polls, drafts, disappearing timer, direct/group RPCs, read receipts, Realtime)
3. `migrations/0003_axchat_security_hardening.sql` (scoped `toggle_message_pin` RPC + revoke direct `anon` access)
4. `migrations/0004_axchat_username_communication.sql` (`change_username` + `find_user_by_username` RPCs)
5. `migrations/0005_axchat_whatsapp_parity.sql` (conversation media storage policies, chat management RPCs, Channels)
6. `migrations/0006_axchat_remaining_features.sql` (view-once media, events/RSVPs, shared notes, channel reactions, device link codes, `ring_call`/`respond_call`, notification triggers, group admin RPCs, blocked users, storage summary, universal search, data export)
7. `migrations/0007_axchat_stability_and_whatsapp_polish.sql` (indexes, chat pin/unread helpers, starred-message retrieval)
8. `migrations/0008_axchat_traffic_and_scale.sql` (indexes, message/connection-request rate limits, cleanup function)
9. `migrations/0009_axchat_rls_policy_hardening.sql` (immutable message routing, sender-only edits, legacy member-wide update policy removal, membership checks, status media audience enforcement)
10. `migrations/0010_axchat_username_auth_and_password_hints.sql` (optional password hints, rate-limited username-auth operations, and restricted public username-availability RPC)

The current Supabase-backed implementation is not end-to-end encrypted. See the root README's **Current Security Status** before deploying or describing its confidentiality properties.
Migrations `0009` and `0010` are repository changes only; neither has been applied to a deployed project. The rate-limit cleanup function is not scheduled by the migration; configure a trusted scheduled database job to call `public.cleanup_auth_surface_rate_limits()` at least daily, or expired HMAC digest rows will remain in the table.

## Username-Only App Flow

Deploy the `username-auth` Edge Function after applying migrations `0001` through `0010`. The browser submits only a username and password; the function resolves the username to the existing Auth user ID and uses the internal Auth email without returning it to the browser. New accounts receive a synthetic `@users.axchat.app` Auth email, confirmed by the server. Do not collect a real email or phone number in the app UI.

Set these Edge Function secrets in the Supabase project:
- `AXCHAT_RATE_LIMIT_HMAC_KEY` — a randomly generated secret with at least 32 characters. Keep it private and rotate only with awareness that rate-limit digest keys will change.
- `AXCHAT_ALLOWED_ORIGINS` — comma-separated exact HTTPS origins for deployed web clients (for example `https://chat.example.com`). Add local development origins only in non-production environments.

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the function runtime. Never expose the service-role key to the browser. The Edge Function depends on the trusted `cf-connecting-ip` header supplied by the Supabase/Cloudflare edge; it fails closed if the header or HMAC secret is missing. Do not replace it with an untrusted client-supplied forwarding header.

The migration does not silently change any existing Auth email or password. Existing email/password accounts can continue through the username UI because the Edge Function resolves their existing Auth identity server-side. Existing OAuth-only accounts without a password are not automatically migrated. Supabase Auth remains email-based internally, and its direct Auth API can still accept legacy email/password identities outside the AX Chat UI; disabling direct email access requires a separately reviewed migration and provider-level design. Do not claim that the provider itself enforces username-only access.

Password hints are stored in a separate table with owner-only RLS, but the server-role Edge Function can read them to return them to the requester. Anyone who knows a username can request its hints, subject to rate limits. They are not confidential from the service and must never be used as authentication or recovery factors. Database/platform encryption at rest is not equivalent to application-level hint encryption.

Copy your project URL and **publishable** key into `.env.local` (never put secret/`service_role` keys in the frontend).
