# AXChat (`com.axchat.app`) — Production Deployment Guide

## 1. Database Deployment (Supabase PostgreSQL)
Apply migrations **in order** in a dedicated Supabase project (never reset an existing production DB):
1. `supabase/migrations/0001_axchat_schema.sql`
2. `supabase/migrations/0002_axchat_messaging_upgrade.sql`
3. `supabase/migrations/0003_axchat_security_hardening.sql`

Configure **Authentication → Providers → Email**:
- Keep **Email** enabled.
- Disable **Confirm email** for instant username-based registration.
- Under **Authentication → URL Configuration**, set:
  - Site URL: `https://[YOUR_DOMAIN]`
  - Redirect URLs: `https://[YOUR_DOMAIN]/*`

Enable **Automated Backups** in Supabase Project Settings → Database → Backups.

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
