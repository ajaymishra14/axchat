# AXChat Supabase Setup

1. Create a new Supabase project (or pick a dedicated project for AXChat).
2. Open the **SQL Editor** and run migrations in order:
   - `migrations/0001_axchat_schema.sql` (base 20 tables, RLS, storage, auth RPCs)
   - `migrations/0002_axchat_messaging_upgrade.sql`
   - `migrations/0003_axchat_security_hardening.sql` (scoped `toggle_message_pin` RPC + revoke `anon`)
   - `migrations/0004_axchat_username_communication.sql` (`change_username` + `find_user_by_username` RPCs) (bookmarks, polls, drafts, disappearing timer, direct/group RPCs, read receipts, Realtime publication)
3. In **Authentication → Providers → Email**:
   - Keep **Email** enabled.
   - Disable **Confirm email** so username-based accounts can sign in immediately without requiring a real email address. (Optional recovery emails are stored separately on `public.users.recovery_email`.)
4. Copy your project URL and **anon / publishable** key into `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
   ```
   Never put the `service_role` key in the frontend.
