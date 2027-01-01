import { Database, ExternalLink } from 'lucide-react';
import { APP_CONFIG } from '../../lib/env';

export function SetupBanner() {
  if (APP_CONFIG.isSupabaseConfigured) return null;

  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--warning)]/35 bg-[var(--warning-soft)] text-left">
      <details className="group p-3.5">
        <summary className="flex cursor-pointer list-none items-center gap-3 text-sm font-semibold text-[var(--text-primary)]">
          <Database className="h-4 w-4 shrink-0 text-[var(--warning)]" />
          <span className="flex-1">Connect Supabase to activate live AXChat auth</span>
          <span className="text-xs font-medium text-[var(--text-secondary)] group-open:hidden">Setup details</span>
          <span className="hidden text-xs font-medium text-[var(--text-secondary)] group-open:inline">Hide</span>
        </summary>
        <div className="mt-3 space-y-2.5 border-t border-[var(--warning)]/20 pt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            AXChat does not simulate fake accounts or messages. Enable username sign-in, profile storage,
            and password-hint assistance by applying migrations <code>0001</code>–<code>0010</code>,
            deploying the <code>username-auth</code> Edge Function, and setting its rate-limit HMAC key and
            allowed origins.
          </p>
          <p>
            Copy <code>.env.example</code> to <code>.env.local</code> and set <code>VITE_SUPABASE_URL</code>
            and <code>VITE_SUPABASE_ANON_KEY</code>.
          </p>
          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline"
          >
            Open Supabase Dashboard
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </details>
    </div>
  );
}
