import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AtSign, Check, Copy, Link2, Settings, ShieldCheck } from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../contexts/AuthContext';

export function ProfilePage() {
  const { profile, account, authUser } = useAuth();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const userId = authUser?.id ?? '';
  const displayName = profile?.display_name ?? profile?.username ?? 'AXChat User';

  const usernameValue = profile?.username ?? authUser?.user_metadata?.username ?? "";
  const shareUrl = usernameValue
    ? `${window.location.origin}/chats?u=${encodeURIComponent(usernameValue)}`
    : "";

  const copyUsernameLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyId = async () => {
    if (!userId) return;
    try {
      await navigator.clipboard.writeText(userId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-5 sm:p-8">
      <div className="rounded-[var(--radius-dialog)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
        <div className="flex justify-center">
          <Avatar name={displayName} src={profile?.avatar_url} size="xl" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">{displayName}</h1>
        <p className="text-sm font-medium text-[var(--brand)]">
          @{profile?.username ?? authUser?.user_metadata?.username ?? 'account'}
        </p>
        <p className="mt-3 text-sm text-[var(--text-secondary)] max-w-md mx-auto">
          {profile?.bio || 'No bio added yet.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => void copyUsernameLink()}
            icon={copiedLink ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
          >
            {copiedLink ? "Chat Link Copied!" : "Copy @username Chat Link"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => navigate("/settings")}
            icon={<Settings className="h-4 w-4" />}
          >
            Edit Profile & Privacy
          </Button>
        </div>
      </div>

      <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-dialog)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-4 p-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--text-muted)] inline-flex items-center gap-1">
              <AtSign className="h-3.5 w-3.5" /> Direct Chat Link
            </p>
            <p className="truncate font-mono text-xs text-[var(--text-primary)] mt-0.5">
              {shareUrl || "—"}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void copyUsernameLink()}
            icon={copiedLink ? <Check className="h-4 w-4 text-[var(--success)]" /> : <Copy className="h-4 w-4" />}
          >
            {copiedLink ? "Copied" : "Copy"}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-4 p-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--text-muted)]">Unique User ID</p>
            <p className="truncate font-mono text-xs text-[var(--text-primary)] mt-0.5">{userId}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={copyId}
            icon={copied ? <Check className="h-4 w-4 text-[var(--success)]" /> : <Copy className="h-4 w-4" />}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-4 p-4 sm:px-6">
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">Account Status</p>
            <p className="text-sm font-medium capitalize mt-0.5">
              {account?.account_status ?? 'active'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-xs font-medium text-[var(--success)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Protected
          </span>
        </div>

        <div className="p-4 sm:px-6">
          <p className="text-xs font-medium text-[var(--text-muted)]">Joined</p>
          <p className="text-sm mt-0.5">
            {account?.created_at
              ? new Date(account.created_at).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })
              : '—'}
          </p>
        </div>
      </div>
    </div>
  );
}
