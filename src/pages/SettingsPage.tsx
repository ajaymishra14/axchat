import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  Save,
  Shield,
  Sun,
  Trash2,
} from 'lucide-react';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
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
import type { UserSessionRecord, VisibilityOption } from '../types/database';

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
  const [deleteConfirm, setDeleteConfirm] = useState('');

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setNewUsername(profile?.username ?? '');
    setDisplayName(profile?.display_name ?? '');
    setBio(profile?.bio ?? '');
  }, [profile?.display_name, profile?.bio]);

  useEffect(() => {
    setRecoveryEmail(account?.recovery_email ?? '');
  }, [account?.recovery_email]);

  const loadSessions = useCallback(async () => {
    if (!supabase || !authUser) return;
    const { data } = await supabase
      .from('user_sessions')
      .select('*')
      .eq('user_id', authUser.id)
      .is('revoked_at', null)
      .order('last_active_at', { ascending: false });
    setSessions((data as UserSessionRecord[] | null) ?? []);
  }, [authUser]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleChangeUsername = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const parsed = usernameSchema.safeParse(newUsername);
    if (!parsed.success) {
      setNotice({ kind: "err", text: parsed.error.issues[0]?.message ?? "Invalid username." });
      return;
    }
    setBusy("username");
    const { error } = await changeUsername(parsed.data);
    setBusy(null);
    setNotice(
      error
        ? { kind: "err", text: error }
        : { kind: "ok", text: `Username updated to @${parsed.data}.` },
    );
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
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const path = `${authUser.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type });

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
    if (error) {
      setNotice({ kind: 'err', text: error });
    } else {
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
    const { error } = await supabase
      .from('user_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', s.id);
    setBusy(null);
    if (error) {
      setNotice({ kind: 'err', text: error.message });
    } else if (s.session_key === sessionKey) {
      await signOut();
    } else {
      setNotice({ kind: 'ok', text: `Logged out ${s.device_name}.` });
      await loadSessions();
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

  return (
    <div className="mx-auto max-w-3xl p-5 sm:p-8 space-y-6 pb-16">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage your AXChat profile, theme, privacy, active sessions, and account security.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.kind === 'ok'
              ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
              : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Profile Section */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar
              name={profile?.display_name ?? profile?.username ?? 'AX'}
              src={profile?.avatar_url}
              size="lg"
            />
            <div>
              <h2 className="text-base font-semibold">Profile</h2>
              <p className="text-xs text-[var(--text-muted)]">@{profile?.username}</p>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={handleAvatarUpload}
          />
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'avatar'}
            onClick={() => fileInputRef.current?.click()}
            icon={<Camera className="h-4 w-4" />}
          >
            Change photo
          </Button>
        </div>

        <form onSubmit={handleChangeUsername} className="flex flex-col sm:flex-row sm:items-end gap-3 border-b border-[var(--border-subtle)] pb-5">
          <div className="flex-1">
            <Input
              label="Unique @username (used for communication)"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
              hint="3–24 chars: lowercase letters, numbers, underscores."
            />
          </div>
          <Button type="submit" variant="secondary" size="md" loading={busy === "username"}>
            Update Username
          </Button>
        </form>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <Input
            label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">Bio</label>
            <textarea
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write a short bio..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            />
          </div>
          <Button type="submit" loading={busy === 'profile'} icon={<Save className="h-4 w-4" />}>
            Save Profile
          </Button>
        </form>
      </section>

      {/* Theme Section */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="grid grid-cols-3 gap-2">
          {themeOptions.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTheme(id)}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                theme === id
                  ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Privacy Controls */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[var(--brand)]" />
          <h2 className="text-base font-semibold">Privacy</h2>
        </div>

        {(
          [
            { key: 'last_seen_visibility', label: 'Last Seen Visibility' },
            { key: 'online_visibility', label: 'Online Status Visibility' },
            { key: 'avatar_visibility', label: 'Profile Photo Visibility' },
          ] as const
        ).map(({ key, label }) => (
          <div key={key} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-sm text-[var(--text-primary)]">{label}</span>
            <select
              value={profile?.[key] ?? 'everyone'}
              disabled={busy === key}
              onChange={(e) => handleVisibility(key, e.target.value as VisibilityOption)}
              className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            >
              <option value="everyone">Everyone</option>
              <option value="contacts">Contacts only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
        ))}

        <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
          <span className="text-sm">Send read receipts</span>
          <input
            type="checkbox"
            checked={profile?.read_receipts_enabled ?? true}
            onChange={(e) => void updateProfile({ read_receipts_enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--brand)]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <span className="text-sm">Allow connection requests</span>
          <input
            type="checkbox"
            checked={profile?.allow_connection_requests ?? true}
            onChange={(e) => void updateProfile({ allow_connection_requests: e.target.checked })}
            className="h-4 w-4 accent-[var(--brand)]"
          />
        </label>
      </section>

      {/* Account Security */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6">
        <h2 className="text-base font-semibold">Account Security</h2>

        <form onSubmit={handleSaveRecoveryEmail} className="space-y-3">
          <Input
            label="Optional Recovery Email (private)"
            type="email"
            placeholder="you@example.com"
            value={recoveryEmail}
            onChange={(e) => setRecoveryEmail(e.target.value)}
            hint="Stored in your private account row and never exposed in search."
          />
          <Button type="submit" variant="secondary" size="sm" loading={busy === 'email'}>
            Save Recovery Email
          </Button>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-5">
          <form onSubmit={handleChangePassword} className="space-y-3">
            <h3 className="text-sm font-semibold">Change Password</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <Input
                label="New Password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, letter & number"
              />
              <Input
                label="Confirm Password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm" loading={busy === 'password'}>
              Update Password
            </Button>
          </form>
        </div>
      </section>

      {/* Active Sessions */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Active Sessions</h2>
          <Button variant="ghost" size="sm" onClick={() => void signOut()} icon={<LogOut className="h-4 w-4" />}>
            Sign out
          </Button>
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
                        {isCurrent && (
                          <span className="ml-1 rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--brand-soft-text)]">
                            This device
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Active {formatRelativeTime(s.last_active_at)}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busy === s.id}
                    onClick={() => revokeSession(s)}
                  >
                    Revoke
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <section className="rounded-3xl border border-[var(--danger)]/40 bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-[var(--danger)]">Delete Account</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Permanently deletes your AXChat account, profile, contacts, and sessions. This action
          cannot be undone. Type <strong>{profile?.username}</strong> to confirm.
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Input
            placeholder={`Type ${profile?.username ?? 'username'}`}
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
          />
          <Button
            variant="danger"
            loading={busy === 'delete'}
            onClick={handleDeleteAccount}
            icon={<Trash2 className="h-4 w-4" />}
            className="shrink-0"
          >
            Delete Account
          </Button>
        </div>
      </section>
    </div>
  );
}
