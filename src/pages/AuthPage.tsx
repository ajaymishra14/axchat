import { useEffect, useState, type FormEvent } from 'react';
import {
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
  XCircle,
} from 'lucide-react';
import { AXChatLogo } from '../components/brand/AXChatLogo';
import { SetupBanner } from '../components/layout/SetupBanner';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { signInSchema, signUpSchema, USERNAME_REGEX } from '../lib/validation';

type AuthMode = 'signin' | 'signup' | 'recovery';

export function AuthPage() {
  const { signIn, signUp, signInWithGoogle, sendPasswordReset, checkUsernameAvailable, isConfigured } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [useEmailForLogin, setUseEmailForLogin] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mode !== 'signup' || !isConfigured) {
      setAvailability('idle');
      return;
    }

    const clean = username.trim().toLowerCase();
    if (!USERNAME_REGEX.test(clean)) {
      setAvailability('idle');
      return;
    }

    setAvailability('checking');
    const timer = window.setTimeout(async () => {
      const ok = await checkUsernameAvailable(clean);
      setAvailability(ok ? 'available' : 'taken');
    }, 350);

    return () => window.clearTimeout(timer);
  }, [username, mode, isConfigured, checkUsernameAvailable]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setFieldErrors({});
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (!isConfigured) {
      setFormError('Configure Supabase in .env.local first to create an account or sign in.');
      return;
    }

    if (mode === 'signin') {
      const parsed = signInSchema.safeParse({ identifier, password });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        parsed.error.issues.forEach((issue) => {
          const key = String(issue.path[0] ?? '');
          if (key && !errs[key]) errs[key] = issue.message;
        });
        setFieldErrors(errs);
        return;
      }

      setSubmitting(true);
      const { error } = await signIn(parsed.data);
      setSubmitting(false);
      if (error) setFormError(error);
      return;
    }

    if (mode === 'signup') {
      const parsed = signUpSchema.safeParse({
        username,
        displayName,
        password,
        recoveryEmail,
      });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        parsed.error.issues.forEach((issue) => {
          const key = String(issue.path[0] ?? '');
          if (key && !errs[key]) errs[key] = issue.message;
        });
        setFieldErrors(errs);
        return;
      }

      setSubmitting(true);
      if (useEmailForLogin && !parsed.data.recoveryEmail) {
        setFieldErrors({ recoveryEmail: 'Enter an email address or uncheck the email login option.' });
        return;
      }
      const { error } = await signUp({ ...parsed.data, useEmailForLogin });
      setSubmitting(false);
      if (error) setFormError(error);
    }
  };

  return (
    <div className="min-h-full w-full flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Brand Panel (desktop) */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[48%] flex-col justify-between p-12 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #14b8a6 0%, transparent 70%)' }}
        />
        <AXChatLogo size="lg" />

        <div className="max-w-md space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-medium text-[var(--brand-soft-text)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Username-first privacy · No phone required
          </div>
          <h1 className="text-4xl font-bold tracking-tight leading-tight">
            Independent messaging built for speed and privacy.
          </h1>
          <p className="text-base text-[var(--text-secondary)] leading-relaxed">
            Connect with friends, groups, and communities using only your unique AXChat username.
            Built on PostgreSQL with strict Row Level Security and Android-ready architecture.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { label: 'No phone number', desc: 'Register with @username only' },
              { label: 'Optional email', desc: 'Add recovery whenever you want' },
              { label: 'Session control', desc: 'Manage & revoke devices' },
              { label: 'Privacy controls', desc: 'Granular visibility settings' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
              >
                <p className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          AXChat · Package <code className="font-mono">com.axchat.app</code> · Phase 1 Foundation
        </p>
      </div>

      {/* Right Auth Card */}
      <div className="flex-1 flex flex-col items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <div className="lg:hidden">
              <AXChatLogo size="md" />
            </div>
            <div className="hidden lg:block" />
            <Button
              variant="ghost"
              size="sm"
              aria-label="Toggle theme"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              icon={resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            >
              {resolvedTheme === 'dark' ? 'Light' : 'Dark'}
            </Button>
          </div>

          <SetupBanner />

          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
            {mode !== 'recovery' ? (
              <>
                <div className="mb-6">
                  <h2 className="text-2xl font-bold tracking-tight">
                    {mode === 'signin' ? 'Welcome back' : 'Create your AXChat ID'}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {mode === 'signin'
                      ? 'Sign in with your username or email address and password.'
                      : 'Choose a unique username. No phone number or Google login required.'}
                  </p>
                </div>

                {/* Mode Switcher */}
                <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-surface-muted)] p-1 mb-6">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className={`rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`rounded-lg py-2 text-sm font-medium transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {mode === 'signin' ? (
                    <Input
                      label="Username or Email"
                      name="identifier"
                      autoComplete="username"
                      placeholder="e.g. alex_m or you@example.com"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value.trim())}
                      leftIcon={<Mail className="h-4 w-4" />}
                      error={fieldErrors.identifier}
                    />
                  ) : (
                    <Input
                    label="Username"
                    name="username"
                    autoComplete="username"
                    placeholder="e.g. alex_m"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    leftIcon={<AtSign className="h-4 w-4" />}
                    error={fieldErrors.username}
                    hint={
                      mode === 'signup' && availability === 'idle'
                        ? '3–24 chars: lowercase letters, numbers, underscores.'
                        : mode === 'signup' && availability === 'checking'
                          ? 'Checking availability...'
                          : mode === 'signup' && availability === 'available'
                            ? 'Username is available.'
                            : mode === 'signup' && availability === 'taken'
                              ? 'That username is already taken.'
                              : undefined
                    }
                    rightSlot={
                      mode === 'signup' && availability === 'available' ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                      ) : mode === 'signup' && availability === 'taken' ? (
                        <XCircle className="h-4 w-4 text-[var(--danger)]" />
                      ) : undefined
                    }
                  />
                  )}

                  {mode === 'signup' && (
                    <Input
                      label="Display Name"
                      name="displayName"
                      autoComplete="name"
                      placeholder="How others see you"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      leftIcon={<UserRound className="h-4 w-4" />}
                      error={fieldErrors.displayName}
                    />
                  )}

                  <Input
                    label="Password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    placeholder={mode === 'signin' ? 'Enter your password' : 'Min 8 chars with letter & number'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    leftIcon={<Lock className="h-4 w-4" />}
                    error={fieldErrors.password}
                    rightSlot={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    }
                  />

                  {mode === 'signup' && (
                    <Input
                      label="Recovery Email (optional)"
                      name="recoveryEmail"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                      leftIcon={<Mail className="h-4 w-4" />}
                      error={fieldErrors.recoveryEmail}
                      hint="Kept private. Never shown in search or to other users."
                    />
                    )}
                  {mode === 'signup' && (
                    <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={useEmailForLogin}
                        onChange={(e) => setUseEmailForLogin(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                      />
                      <span>
                        Also allow signing in and resetting password with this email address.
                      </span>
                    </label>
                  )}

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
                    >
                      {formError}
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    loading={submitting}
                    disabled={!isConfigured || (mode === 'signup' && availability === 'taken')}
                    className="w-full"
                  >
                    {mode === 'signin' ? 'Sign In to AXChat' : 'Create AXChat Account'}
                  </Button>

                  <div className="relative my-2 flex items-center">
                    <div className="flex-1 border-t border-[var(--border-subtle)]" />
                    <span className="px-3 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">or</span>
                    <div className="flex-1 border-t border-[var(--border-subtle)]" />
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={!isConfigured}
                    className="w-full"
                    onClick={async () => {
                      setFormError(null);
                      const { error } = await signInWithGoogle();
                      if (error) setFormError(error);
                    }}
                  >
                    Continue with Google (optional)
                  </Button>

                  {mode === 'signin' && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => switchMode('recovery')}
                        className="text-xs font-medium text-[var(--brand)] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </form>
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h2 className="text-xl font-bold tracking-tight">Reset Password</h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  If your account uses an email address for sign-in, enter it below to receive a
                  password reset link from Supabase Auth.
                </p>
                <Input
                  label="Account Email"
                  type="email"
                  placeholder="you@example.com"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  leftIcon={<Mail className="h-4 w-4" />}
                />
                {resetStatus && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                      resetStatus.kind === 'ok'
                        ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                        : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'
                    }`}
                  >
                    {resetStatus.text}
                  </div>
                )}
                <Button
                  className="w-full"
                  loading={submitting}
                  onClick={async () => {
                    setResetStatus(null);
                    setSubmitting(true);
                    const { error } = await sendPasswordReset(resetEmail);
                    setSubmitting(false);
                    setResetStatus(
                      error
                        ? { kind: 'err', text: error }
                        : { kind: 'ok', text: 'If that email is registered, a reset link has been sent.' },
                    );
                  }}
                >
                  Send Reset Link
                </Button>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs text-[var(--text-secondary)] space-y-1">
                  <p className="font-semibold text-[var(--text-primary)]">Username-only account?</p>
                  <p>Open <strong>Settings → Account Security</strong> on any device where you are signed in to update your password.</p>
                </div>
                <Button variant="secondary" className="w-full" onClick={() => { setResetStatus(null); switchMode('signin'); }}>
                  Back to Sign In
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
