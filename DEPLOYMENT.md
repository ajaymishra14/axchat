# AXChat (`com.axchat.app`) — Production Deployment Guide

## 1. Database Deployment (Supabase PostgreSQL)
Apply migrations **in order** in a dedicated Supabase project (never reset an existing production DB):
1. `supabase/migrations/0001_axchat_schema.sql`
2. `supabase/migrations/0002_axchat_messaging_upgrade.sql`
3. `supabase/migrations/0003_axchat_security_hardening.sql`
4. `supabase/migrations/0004_axchat_username_communication.sql`
5. `supabase/migrations/0005_axchat_whatsapp_parity.sql`
6. `supabase/migrations/0006_axchat_remaining_features.sql`
7. `supabase/migrations/0007_axchat_stability_and_whatsapp_polish.sql`
8. `supabase/migrations/0008_axchat_traffic_and_scale.sql`
9. `supabase/migrations/0009_axchat_rls_policy_hardening.sql`
10. `supabase/migrations/0010_axchat_username_auth_and_password_hints.sql`

Deploy the `supabase/functions/username-auth` Edge Function and configure its `AXCHAT_RATE_LIMIT_HMAC_KEY` and `AXCHAT_ALLOWED_ORIGINS` secrets before enabling the username-only app flow. The rate-limit HMAC key must be random and at least 32 characters; allowed origins must be exact production HTTPS origins. Supabase supplies its URL, anon key, and service-role key to the Edge Function runtime.
Schedule a trusted database maintenance task to call `public.cleanup_auth_surface_rate_limits()` at least daily; migration `0010` does not create a scheduler.

Configure **Authentication → Providers → Email**:
- Keep **Email** enabled.
- Do not collect email in the app UI. New accounts are created by the Edge Function with a server-generated synthetic Auth email and confirmed internally.
- Under **Authentication → URL Configuration**, set:
  - Site URL: `https://[YOUR_DOMAIN]`
  - Redirect URLs: `https://[YOUR_DOMAIN]/*`

Enable **Automated Backups** in Supabase Project Settings → Database → Backups for this legacy hosted setup. This is not an AXChat key-recovery mechanism and does not make stored message content end-to-end encrypted.

The username-only UI does not disable direct email/password authentication to legacy Supabase Auth identities. No existing Auth identities are changed by migration `0010`; OAuth-only accounts without a password require a separate, user-authorized migration plan. See `supabase/README.md` for these limitations and the trusted edge-IP/rate-limit requirements.

## 2. Frontend Hosting (Vercel)
`vercel.json` is pre-configured with:
- SPA rewrites (excluding static assets, `sw.js`, `manifest.webmanifest`, `offline.html`).
- Security headers (`HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`).
- Immutable caching for `/assets/*` and no-cache for `/sw.js`.

Required Vercel Environment Variables (Production):
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase anon / publishable key (**never** `service_role`)
- `VITE_APP_NAME` — `AXChat`
- `VITE_APP_PACKAGE` — `com.axchat.app`

## 3. Custom Domain & HTTPS (`[YOUR_DOMAIN]`)
- Add `[YOUR_DOMAIN]` in Vercel → Settings → Domains.
- Add the A / CNAME DNS records provided by Vercel.
- HTTPS / SSL and HTTP→HTTPS redirects are provisioned automatically.

## 4. Android Readiness Plan (`com.axchat.app`)
Capacitor is not yet installed. When ready for an Android APK/AAB:
1. `npm install @capacitor/core @capacitor/cli @capacitor/android`
2. `npx cap init AXChat com.axchat.app --web-dir dist`
3. Configure `CAMERA`, `RECORD_AUDIO`, and `POST_NOTIFICATIONS` permissions in `android/app/src/main/AndroidManifest.xml`.
4. Add deep link scheme for auth redirects (`axchat://auth/callback`) to Supabase Redirect URLs.
5. Configure Firebase Cloud Messaging (FCM) for native push notifications.

## 5. Rollback Procedure
- Frontend: Vercel → Deployments → select previous healthy deployment → **Promote to Production**.
- Database: Always apply forward-only additive migrations; restore from Supabase automated backups only for disaster recovery.
