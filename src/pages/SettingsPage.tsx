import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Camera,
  Database,
  Download,
  HelpCircle,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Save,
  Shield,
  ShieldOff,
  Smartphone,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { getAppLockHash, hashPin, setAppLockHash } from '../components/layout/AppLockGate';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type ThemeMode } from '../contexts/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  optionalEmailSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  usernameSchema,
} from '../lib/validation';
import { extractErrorMessage, formatRelativeTime } from '../lib/utils';
import { isSoundsEnabled, setSoundsEnabled } from '../lib/sounds';
import { optimizeImageForUpload } from '../lib/mediaOptimize';
import type {
  BlockedUserSummary,
  StorageSummary,
  UserSessionRecord,
  VisibilityOption,
} from '../types/database';

interface MfaFactorRow {
  id: string;
  friendly_name?: string;
  status: string;
}

export function SettingsPage() {
  const {
    profile,
    account,
    authUser,
    sessionKey,
    updateProfile,
    updateRecoveryEmail,
    changeUsername,
    changePassword,
    signOut,
    deleteAccount,
  } = useAuth();
  const { theme, setTheme } = useTheme();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newUsername, setNewUsername] = useState(profile?.username ?? '');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [recoveryEmail, setRecoveryEmail] = useState(account?.recovery_email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sessions, setSessions] = useState<UserSessionRecord[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserSummary[]>([]);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  // MFA (Real Supabase TOTP)
  const [mfaFactors, setMfaFactors] = useState<MfaFactorRow[]>([]);
  const [enrollData, setEnrollData] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');

  // Device App Lock PIN
  const [appLockEnabled, setAppLockEnabled] = useState<boolean>(() => Boolean(getAppLockHash()));
  const [pinInput, setPinInput] = useState('');

  // Linked Device code
  const [linkCode, setLinkCode] = useState<string | null>(null);

  // Notifications & Accessibility
  const [soundsOn, setSoundsOn] = useState<boolean>(() => isSoundsEnabled());
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const [fontScale, setFontScale] = useState<'small' | 'normal' | 'large'>(() => {
    try {
      const saved = localStorage.getItem('axchat.fontScale');
      if (saved === 'small' || saved === 'large') return saved;
    } catch {
      // ignore
    }
    return 'normal';
  });

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setNewUsername(profile?.username ?? '');
    setDisplayName(profile?.display_name ?? '');
    setBio(profile?.bio ?? '');
  }, [profile?.username, profile?.display_name, profile?.bio]);

  useEffect(() => {
    setRecoveryEmail(account?.recovery_email ?? '');
  }, [account?.recovery_email]);

  const loadAccountData = useCallback(async () => {
    if (!supabase || !authUser) return;
    const [{ data: sessRows }, { data: blkRows }, { data: storRows }, mfaRes] = await Promise.all([
      supabase.from('user_sessions').select('*').eq('user_id', authUser.id).is('revoked_at', null).order('last_active_at', { ascending: false }),
      supabase.rpc('get_my_blocked_users'),
      supabase.rpc('get_my_storage_summary'),
      supabase.auth.mfa.listFactors(),
    ]);
    setSessions((sessRows as UserSessionRecord[] | null) ?? []);
    setBlockedUsers((blkRows as BlockedUserSummary[] | null) ?? []);
    const sRow = ((storRows as StorageSummary[] | null) ?? [])[0] ?? null;
    setStorage(sRow);
    setMfaFactors((mfaRes.data?.totp as MfaFactorRow[] | undefined) ?? []);
  }, [authUser]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  const handleChangeUsername = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = usernameSchema.safeParse(newUsername);
    if (!parsed.success) {
      setNotice({ kind: 'err', text: parsed.error.issues[0]?.message ?? 'Invalid username.' });
      return;
    }
    setBusy('username');
    const { error } = await changeUsername(parsed.data);
    setBusy(null);
    setNotice(error ? { kind: 'err', text: error } : { kind: 'ok', text: `Username updated to @${parsed.data}.` });
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = profileUpdateSchema.safeParse({ display_name: displayName, bio });
    if (!parsed.success) {
      setNotice({ kind: 'err', text: parsed.error.issues[0]?.message ?? 'Invalid profile values.' });
      return;
    }
    setBusy('profile');
    const { error } = await updateProfile(parsed.data);
    setBusy(null);
    setNotice(error ? { kind: 'err', text: error } : { kind: 'ok', text: 'Profile updated.' });
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase || !authUser) return;
    if (!file.type.startsWith('image/')) {
      setNotice({ kind: 'err', text: 'Please select an image file (JPEG, PNG, WebP, or GIF).' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice({ kind: 'err', text: 'Avatar image must be 5 MB or smaller.' });
      return;
    }
    setBusy('avatar');
    setNotice(null);
    try {
      const optimized = await optimizeImageForUpload(file, 512, 0.85);
      const ext = optimized.name.split('.').pop()?.toLowerCase() || 'webp';
      const path = `${authUser.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, optimized, { upsert: true, contentType: optimized.type, cacheControl: '31536000' });
      if (uploadError) {
        setNotice({ kind: 'err', text: uploadError.message });
        return;
      }
      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
      const { error } = await updateProfile({ avatar_url: pub.publicUrl });
      setNotice(error ? { kind: 'err', text: error } : { kind: 'ok', text: 'Profile picture updated.' });
    } catch (err) {
      setNotice({ kind: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleEnrollMfa = async () => {
    if (!supabase) return;
    setBusy('mfa');
    setNotice(null);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'AXChat Authenticator' });
    setBusy(null);
    if (error || !data) {
      setNotice({ kind: 'err', text: error?.message ?? 'Could not start 2FA enrollment.' });
      return;
    }
    setEnrollData({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !enrollData || totpCode.trim().length !== 6) return;
    setBusy('mfa-verify');
    setNotice(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollData.factorId, code: totpCode.trim() });
    setBusy(null);
    if (error) {
      setNotice({ kind: 'err', text: error.message });
      return;
    }
    setEnrollData(null);
    setTotpCode('');
    setNotice({ kind: 'ok', text: 'Two-step verification (TOTP) enabled!' });
    await loadAccountData();
  };

  const handleRemoveMfa = async (factorId: string) => {
    if (!supabase) return;
    setBusy(factorId);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(null);
    setNotice(error ? { kind: 'err', text: error.message } : { kind: 'ok', text: '2FA factor removed.' });
    await loadAccountData();
  };

  const handleSaveAppLock = async (e: FormEvent) => {
    e.preventDefault();
    const clean = pinInput.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 6) {
      setNotice({ kind: 'err', text: 'Enter a 4 to 6 digit PIN.' });
      return;
    }
    const h = await hashPin(clean);
    setAppLockHash(h);
    setAppLockEnabled(true);
    setPinInput('');
    setNotice({ kind: 'ok', text: 'Device App Lock PIN enabled.' });
  };

  const handleDisableAppLock = () => {
    setAppLockHash(null);
    setAppLockEnabled(false);
    setNotice({ kind: 'ok', text: 'Device App Lock disabled.' });
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotice({ kind: 'err', text: 'Browser notifications are not supported here.' });
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    setNotice(
      perm === 'granted'
        ? { kind: 'ok', text: 'Browser notifications enabled.' }
        : { kind: 'err', text: `Notification permission: ${perm}` },
    );
  };

  const handleFontScale = (scale: 'small' | 'normal' | 'large') => {
    setFontScale(scale);
    try {
      localStorage.setItem('axchat.fontScale', scale);
    } catch {
      // ignore
    }
    document.documentElement.style.fontSize = scale === 'large' ? '18px' : scale === 'small' ? '14px' : '16px';
  };

  const handleExportBackup = async () => {
    if (!supabase) return;
    setBusy('backup');
    const { data, error } = await supabase.rpc('export_my_data');
    setBusy(null);
    if (error || !data) {
      setNotice({ kind: 'err', text: error?.message ?? 'Could not export backup.' });
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `axchat-backup-${profile?.username ?? 'account'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ kind: 'ok', text: 'Account backup JSON downloaded.' });
  };

  const handleGenerateLinkCode = async () => {
    if (!supabase || !authUser) return;
    setBusy('link');
    const code = Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const { error } = await supabase.from('device_link_requests').insert({
      user_id: authUser.id,
      link_code: code,
      device_label: 'Linked Device',
    });
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error.message });
    else setLinkCode(code);
  };

  const handleUnblock = async (blockId: string, username: string) => {
    if (!supabase) return;
    setBusy(blockId);
    const { error } = await supabase.from('blocked_users').delete().eq('id', blockId);
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error.message });
    else {
      setNotice({ kind: 'ok', text: `@${username} unblocked.` });
      await loadAccountData();
    }
  };

  const handleSaveRecoveryEmail = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = optionalEmailSchema.safeParse(recoveryEmail);
    if (!parsed.success) {
      setNotice({ kind: 'err', text: parsed.error.issues[0]?.message ?? 'Invalid email.' });
      return;
    }
    setBusy('email');
    const { error } = await updateRecoveryEmail(parsed.data ?? null);
    setBusy(null);
    setNotice(error ? { kind: 'err', text: error } : { kind: 'ok', text: 'Recovery email saved.' });
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = passwordChangeSchema.safeParse({ newPassword, confirmPassword });
    if (!parsed.success) {
      setNotice({ kind: 'err', text: parsed.error.issues[0]?.message ?? 'Invalid password.' });
      return;
    }
    setBusy('password');
    const { error } = await changePassword(parsed.data.newPassword);
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error });
    else {
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ kind: 'ok', text: 'Password updated successfully.' });
    }
  };

  const handleVisibility = async (
    field: 'last_seen_visibility' | 'online_visibility' | 'avatar_visibility',
    value: VisibilityOption,
  ) => {
    setBusy(field);
    const { error } = await updateProfile({ [field]: value });
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error });
  };

  const revokeSession = async (s: UserSessionRecord) => {
    if (!supabase) return;
    setBusy(s.id);
    const { error } = await supabase.from('user_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', s.id);
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error.message });
    else if (s.session_key === sessionKey) await signOut();
    else {
      setNotice({ kind: 'ok', text: `Logged out ${s.device_name}.` });
      await loadAccountData();
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm.trim().toLowerCase() !== (profile?.username ?? '').toLowerCase()) {
      setNotice({ kind: 'err', text: 'Type your exact username to confirm account deletion.' });
      return;
    }
    setBusy('delete');
    const { error } = await deleteAccount();
    setBusy(null);
    if (error) setNotice({ kind: 'err', text: error });
  };

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];

  const passkeysSupported = typeof window !== 'undefined' && 'PublicKeyCredential' in window;
  const storageMB = storage ? (Number(storage.attachments_bytes) / (1024 * 1024)).toFixed(2) : '0.00';

  return (
    <div className="mx-auto max-w-3xl p-5 sm:p-8 space-y-6 pb-20">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage your AXChat profile, privacy, 2FA security, notifications, storage, and linked devices.
        </p>
      </div>

      {notice && (
        <div role="status" className={`rounded-xl border px-4 py-3 text-sm ${notice.kind === 'ok' ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]' : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'}`}>
          {notice.text}
        </div>
      )}

      {/* Profile & Username */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={profile?.display_name ?? profile?.username ?? 'AX'} src={profile?.avatar_url} size="lg" />
            <div>
              <h2 className="text-base font-semibold">Profile</h2>
              <p className="text-xs text-[var(--text-muted)]">@{profile?.username}</p>
            </div>
          </div>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleAvatarUpload} />
          <Button variant="secondary" size="sm" loading={busy === 'avatar'} onClick={() => fileInputRef.current?.click()} icon={<Camera className="h-4 w-4" />}>
            Change photo
          </Button>
        </div>

        <form onSubmit={handleChangeUsername} className="flex flex-col sm:flex-row sm:items-end gap-3 border-b border-[var(--border-subtle)] pb-5">
          <div className="flex-1">
            <Input
              label="Unique @username (used for communication)"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              hint="3–24 chars: lowercase letters, numbers, underscores."
            />
          </div>
          <Button type="submit" variant="secondary" size="md" loading={busy === 'username'}>
            Update Username
          </Button>
        </form>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <Input label="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">About / Bio</label>
            <textarea
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write a short bio..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            />
          </div>
          <Button type="submit" loading={busy === 'profile'} icon={<Save className="h-4 w-4" />}>Save Profile</Button>
        </form>
      </section>

      {/* Appearance & Accessibility */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <h2 className="text-base font-semibold">Appearance & Accessibility</h2>
        <div className="grid grid-cols-3 gap-2">
          {themeOptions.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setTheme(id)} className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors cursor-pointer ${theme === id ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'}`}>
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <span className="inline-flex items-center gap-2 text-sm"><Type className="h-4 w-4 text-[var(--brand)]" /> Text Size</span>
          <div className="flex gap-1.5">
            {(['small', 'normal', 'large'] as const).map((sz) => (
              <button key={sz} type="button" onClick={() => handleFontScale(sz)} className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${fontScale === sz ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'}`}>
                {sz}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--brand)]" />
            <h2 className="text-base font-semibold">Notifications</h2>
          </div>
          <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs capitalize text-[var(--text-secondary)]">{notifPerm}</span>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">Enable browser notifications for incoming messages and calls when AXChat is in the background.</p>
        <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
          <span className="text-sm">In-app message & call sounds</span>
          <input
            type="checkbox"
            checked={soundsOn}
            onChange={(e) => { setSoundsOn(e.target.checked); setSoundsEnabled(e.target.checked); }}
            className="h-4 w-4 accent-[var(--brand)]"
          />
        </label>
        <Button variant="secondary" size="sm" onClick={() => void handleRequestNotifications()} disabled={notifPerm === 'granted' || notifPerm === 'unsupported'}>
          {notifPerm === 'granted' ? 'Notifications Enabled' : 'Enable Browser Notifications'}
        </Button>
      </section>

      {/* Privacy & Blocked Users */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2"><Shield className="h-4 w-4 text-[var(--brand)]" /><h2 className="text-base font-semibold">Privacy & Blocked Contacts</h2></div>
        {([
          { key: 'last_seen_visibility', label: 'Last Seen Visibility' },
          { key: 'online_visibility', label: 'Online Status Visibility' },
          { key: 'avatar_visibility', label: 'Profile Photo Visibility' },
        ] as const).map(({ key, label }) => (
          <div key={key} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-sm">{label}</span>
            <select value={profile?.[key] ?? 'everyone'} disabled={busy === key} onChange={(e) => handleVisibility(key, e.target.value as VisibilityOption)} className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm">
              <option value="everyone">Everyone</option>
              <option value="contacts">Contacts only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
        ))}
        <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
          <span className="text-sm">Send read receipts</span>
          <input type="checkbox" checked={profile?.read_receipts_enabled ?? true} onChange={(e) => void updateProfile({ read_receipts_enabled: e.target.checked })} className="h-4 w-4 accent-[var(--brand)]" />
        </label>
        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <span className="text-sm">Allow connection requests</span>
          <input type="checkbox" checked={profile?.allow_connection_requests ?? true} onChange={(e) => void updateProfile({ allow_connection_requests: e.target.checked })} className="h-4 w-4 accent-[var(--brand)]" />
        </label>

        <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ShieldOff className="h-3.5 w-3.5" /> Blocked Users ({blockedUsers.length})
          </h3>
          {blockedUsers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No blocked users.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
              {blockedUsers.map((b) => (
                <div key={b.block_id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <span>{b.display_name} <span className="text-xs text-[var(--text-muted)]">@{b.username}</span></span>
                  <Button variant="ghost" size="sm" loading={busy === b.block_id} onClick={() => void handleUnblock(b.block_id, b.username)}>Unblock</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Account Security: 2FA TOTP, App Lock, Recovery Email, Password, Passkeys */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6">
        <h2 className="text-base font-semibold">Account Security & Two-Step Verification</h2>

        {/* Real Supabase TOTP MFA */}
        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-[var(--brand)]" /> Two-Step Verification (TOTP)</span>
            <span className="text-xs text-[var(--text-muted)]">{mfaFactors.length > 0 ? 'Active' : 'Off'}</span>
          </div>
          {mfaFactors.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
              <span>{f.friendly_name ?? 'Authenticator App'} ({f.status})</span>
              <Button variant="ghost" size="sm" loading={busy === f.id} onClick={() => void handleRemoveMfa(f.id)}>Remove</Button>
            </div>
          ))}
          {enrollData ? (
            <form onSubmit={handleVerifyMfa} className="space-y-3 pt-2">
              <img src={enrollData.qrCode} alt="Scan with Authenticator App" className="h-40 w-40 rounded-xl bg-white p-2 border" />
              <p className="text-[11px] text-[var(--text-muted)] break-all">Secret: <code className="font-mono">{enrollData.secret}</code></p>
              <div className="flex gap-2">
                <Input placeholder="6-digit code" value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                <Button type="submit" loading={busy === 'mfa-verify'} disabled={totpCode.length !== 6}>Verify</Button>
              </div>
            </form>
          ) : (
            <Button variant="secondary" size="sm" loading={busy === 'mfa'} onClick={() => void handleEnrollMfa()}>
              Set up Authenticator App
            </Button>
          )}
        </div>

        {/* Device App Lock PIN */}
        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold"><Lock className="h-4 w-4 text-[var(--brand)]" /> App Lock (Device PIN)</span>
            <span className="text-xs text-[var(--text-muted)]">{appLockEnabled ? 'Enabled' : 'Off'}</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">Locks the AXChat screen on this browser using a locally hashed PIN (SHA-256). Not a substitute for server-side E2E encryption.</p>
          {appLockEnabled ? (
            <Button variant="secondary" size="sm" onClick={handleDisableAppLock}>Disable App Lock</Button>
          ) : (
            <form onSubmit={handleSaveAppLock} className="flex gap-2">
              <Input type="password" inputMode="numeric" placeholder="4–6 digit PIN" value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))} />
              <Button type="submit" variant="secondary" disabled={pinInput.length < 4}>Enable PIN</Button>
            </form>
          )}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Passkeys (WebAuthn): {passkeysSupported ? 'Supported by this browser (pending Supabase Passkey provider activation).' : 'Not supported in this browser.'}
        </p>

        <form onSubmit={handleSaveRecoveryEmail} className="space-y-3">
          <Input label="Optional Recovery Email (private)" type="email" placeholder="you@example.com" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} hint="Stored in your private account row and never exposed in search." />
          <Button type="submit" variant="secondary" size="sm" loading={busy === 'email'}>Save Recovery Email</Button>
        </form>

        <form onSubmit={handleChangePassword} className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
          <h3 className="text-sm font-semibold">Change Password</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="New Password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 8 chars, letter & number" />
            <Input label="Confirm Password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat new password" />
          </div>
          <Button type="submit" variant="secondary" size="sm" loading={busy === 'password'}>Update Password</Button>
        </form>
      </section>

      {/* Storage & Backup */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2"><Database className="h-4 w-4 text-[var(--brand)]" /><h2 className="text-base font-semibold">Storage & Data Backup</h2></div>
        {storage && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            {[
              { label: 'Messages Sent', val: storage.messages_sent },
              { label: 'Conversations', val: storage.conversations_count },
              { label: 'Uploaded Files', val: storage.attachments_count },
              { label: 'Media Size', val: `${storageMB} MB` },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <p className="text-lg font-bold">{item.val}</p>
                <p className="text-[11px] text-[var(--text-muted)]">{item.label}</p>
              </div>
            ))}
          </div>
        )}
        <Button variant="secondary" size="sm" loading={busy === 'backup'} onClick={() => void handleExportBackup()} icon={<Download className="h-4 w-4" />}>
          Export Account Backup (JSON)
        </Button>
      </section>

      {/* Linked Devices & Active Sessions */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Linked Devices & Sessions</h2>
          <Button variant="ghost" size="sm" onClick={() => void signOut()} icon={<LogOut className="h-4 w-4" />}>Sign out</Button>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <p className="font-semibold flex items-center gap-1.5"><Smartphone className="h-3.5 w-3.5 text-[var(--brand)]" /> Link another device</p>
            <p className="text-[var(--text-muted)]">Generate a 5-minute pairing code for your account.</p>
          </div>
          {linkCode ? (
            <span className="rounded-xl bg-[var(--brand-soft)] px-3 py-1.5 font-mono text-sm font-bold text-[var(--brand-soft-text)]">{linkCode}</span>
          ) : (
            <Button variant="secondary" size="sm" loading={busy === 'link'} onClick={() => void handleGenerateLinkCode()}>Generate Code</Button>
          )}
        </div>

        {sessions.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">No active session records found.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
            {sessions.map((s) => {
              const isCurrent = s.session_key === sessionKey;
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <Laptop className="h-5 w-5 text-[var(--text-muted)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {s.device_name}{' '}
                        {isCurrent && <span className="ml-1 rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--brand-soft-text)]">This device</span>}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">Active {formatRelativeTime(s.last_active_at)}</p>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" loading={busy === s.id} onClick={() => revokeSession(s)}>Revoke</Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Help & About */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-2 text-xs text-[var(--text-secondary)]">
        <h2 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2"><HelpCircle className="h-4 w-4 text-[var(--brand)]" /> Help & About</h2>
        <p><strong>AXChat</strong> · Package <code className="font-mono">com.axchat.app</code> · Free communication platform (zero payment integrations).</p>
        <p>End-to-end encryption (Double Ratchet / Signal Protocol) is <strong>not yet implemented</strong> and is intentionally not claimed until audited. Data is protected in transit via TLS/HTTPS and at rest by PostgreSQL Row Level Security.</p>
      </section>

      {/* Danger Zone */}
      <section className="rounded-3xl border border-[var(--danger)]/40 bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--danger)]">Delete Account</h2>
        <p className="text-xs text-[var(--text-secondary)]">Permanently deletes your AXChat account, profile, contacts, and sessions. Type <strong>{profile?.username}</strong> to confirm.</p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Input placeholder={`Type ${profile?.username ?? 'username'}`} value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} />
          <Button variant="danger" loading={busy === 'delete'} onClick={handleDeleteAccount} icon={<Trash2 className="h-4 w-4" />} className="shrink-0">Delete Account</Button>
        </div>
      </section>
    </div>
  );
}
