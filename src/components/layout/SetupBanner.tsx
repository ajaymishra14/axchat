import { Database, ExternalLink } from 'lucide-react';
import { APP_CONFIG } from '../../lib/env';

export function SetupBanner() {
  if (APP_CONFIG.isSupabaseConfigured) return null;

  return (
    <div className="rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-4 text-left">
      <div className="flex items-start gap-3">
        <Database className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" />
        <div className="space-y-1.5 text-xs leading-relaxed text-[var(--text-primary)]">
          <p className="font-semibold text-sm">Connect Supabase to activate live AXChat auth</p>
          <p className="text-[var(--text-secondary)]">
            AXChat does not simulate fake accounts or fake messages. To sign up, discover users,
            and store profiles in PostgreSQL:
          </p>
          <ol className="list-decimal list-inside space-y-0.5 text-[var(--text-secondary)]">
            <li>
              Run <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">supabase/migrations/0001_axchat_schema.sql</code> in your Supabase SQL Editor.
            </li>
            <li>
              Disable <strong>Confirm email</strong> under Authentication → Providers → Email.
            </li>
            <li>
              Copy <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">.env.example</code> to{' '}
              <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">.env.local</code> and add{' '}
              <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-black/10 px-1 py-0.5 dark:bg-white/10">VITE_SUPABASE_ANON_KEY</code>.
            </li>
          </ol>
          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline pt-1"
          >
            Open Supabase Dashboard
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
