import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, AtSign, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { AXChatLogo } from '../components/brand/AXChatLogo';
import { PasswordHintFields } from '../components/auth/PasswordHintFields';
import { PasswordStrengthIndicator } from '../components/auth/PasswordStrengthIndicator';
import { SetupBanner } from '../components/layout/SetupBanner';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import type { PasswordHints } from '../lib/auth-helpers';
import { signInSchema, signUpSchema, USERNAME_REGEX, usernameSchema } from '../lib/validation';

type AuthMode = 'signin' | 'signup' | 'hints';

const EMPTY_HINTS: PasswordHints = ['', '', ''];

export function AuthPage() {
  const { signIn, signUp, getPasswordHints, checkUsernameAvailable, isConfigured } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [username, setUsername] = useState('');
  const [hintUsername, setHintUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordHints, setPasswordHints] = useState<PasswordHints>(EMPTY_HINTS);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'unavailable'>('idle');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [hintResult, setHintResult] = useState<string[] | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  const [hintFieldError, setHintFieldError] = useState<string | null>(null);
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

    let active = true;
    setAvailability('checking');
    const timer = window.setTimeout(() => {
      void checkUsernameAvailable(clean).then((available) => {
        if (active) setAvailability(available ? 'available' : 'unavailable');
      });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username, mode, isConfigured, checkUsernameAvailable]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setFieldErrors({});
    setFormError(null);
    setHintError(null);
    setHintFieldError(null);
    setHintResult(null);
    setPassword('');
    setConfirmPassword('');
    setPasswordHints(EMPTY_HINTS);
    if (next === 'hints') setHintUsername(username);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (!isConfigured) {
      setFormError('Configure the AXChat backend before creating an account or signing in.');
      return;
    }

    if (mode === 'signin') {
      const parsed = signInSchema.safeParse({ username, password });
      if (!parsed.success) {
        const errors: Record<string, string> = {};
        parsed.error.issues.forEach((issue) => {
          const key = String(issue.path[0] ?? '');
          if (key && !errors[key]) errors[key] = issue.message;
        });
        setFieldErrors(errors);
        return;
      }

      setSubmitting(true);
      const { error } = await signIn(parsed.data);
      setSubmitting(false);
      if (error) setFormError(error);
      return;
    }

    if (mode !== 'signup') return;

    const parsed = signUpSchema.safeParse({
      username,
      password,
      confirmPassword,
      passwordHints,
    });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0] ?? '');
        if (key && !errors[key]) errors[key] = issue.message;
      });
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    const result = await signUp({
      username: parsed.data.username,
      displayName: parsed.data.username,
      password: parsed.data.password,
      passwordHints: parsed.data.passwordHints,
    });
    setSubmitting(false);
    if (result.error) setFormError(result.error);
  };

  const handleHintLookup = async (event: FormEvent) => {
    event.preventDefault();
    setHintError(null);
    setHintFieldError(null);
    setHintResult(null);
    const parsed = usernameSchema.safeParse(hintUsername);
    if (!parsed.success) {
      setHintFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid username.');
      return;
    }
    if (!isConfigured) {
      setHintError('Configure the AXChat backend before requesting password hints.');
      return;
    }

    setSubmitting(true);
    const result = await getPasswordHints(parsed.data);
    setSubmitting(false);
    if (result.error) setHintError(result.error);
    else setHintResult(result.hints);
  };

  const cycleTheme = () => {
    const modes = ['light', 'dark', 'system'] as const;
    const next = modes[(modes.indexOf(theme) + 1) % modes.length];
    setTheme(next);
  };

  const currentThemeLabel = theme === 'system' ? 'System' : theme === 'dark' ? 'Dark' : 'Light';

  return (
    <div className="min-h-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="grid min-h-full lg:grid-cols-[minmax(0,1.05fr)_minmax(440px,0.95fr)]">
        <aside className="auth-visual relative hidden min-h-full flex-col justify-between overflow-hidden p-10 text-[var(--auth-hero-text)] lg:flex xl:p-14">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="auth-orbit absolute right-[8%] top-[14%] h-[26rem] w-[26rem] rounded-full border" />
            <div className="auth-orbit absolute right-[15%] top-[21%] h-[18rem] w-[18rem] rounded-full border" />
            <div className="absolute bottom-[24%] right-[26%] h-2 w-2 rounded-full bg-[var(--brand)]" />
            <div className="absolute bottom-[18%] right-[12%] h-px w-32 rotate-[-32deg] bg-[var(--auth-hero-line)]" />
          </div>
          <AXChatLogo size="md" tone="inverse" />
          <div className="relative z-10 max-w-xl space-y-6 py-16">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--brand)]">A quieter way to connect</p>
            <h1 className="max-w-lg text-5xl font-semibold leading-[1.08] tracking-[-0.055em] xl:text-6xl">
              Conversations, on your terms.
            </h1>
            <p className="max-w-md text-base leading-7 text-[var(--auth-hero-muted)]">
              A focused space for your people, groups, and communities. Sign in with your username and password.
            </p>
          </div>
          <div className="relative z-10 flex items-center gap-3 text-xs text-[var(--auth-hero-muted)]">
            <span className="h-px w-8 bg-[var(--brand)]" />
            <span>AX Chat · Keep your identity yours</span>
          </div>
        </aside>

        <main className="flex min-h-full flex-col px-5 pb-8 pt-safe sm:px-8 lg:px-12">
          <header className="flex min-h-16 items-center justify-between gap-4">
            <div className="lg:hidden">
              <AXChatLogo size="sm" />
            </div>
            <div className="hidden lg:block" />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Theme: ${currentThemeLabel}. Change theme.`}
              onClick={cycleTheme}
              icon={resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            >
              {currentThemeLabel}
            </Button>
          </header>

          <div className="flex flex-1 items-center justify-center py-8">
            <div className="w-full max-w-[460px] space-y-7">
              <SetupBanner />
              {mode === 'hints' ? (
                <section key={mode} className="auth-screen-enter space-y-6" aria-labelledby="hint-title">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Login
                  </button>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--brand)]">Password assistance</p>
                    <h2 id="hint-title" className="text-3xl font-semibold tracking-[-0.045em]">Review your hints</h2>
                    <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                      Hints can remind you, but they cannot prove who you are or change your password.
                    </p>
                  </div>
                  <form onSubmit={handleHintLookup} className="space-y-4" noValidate>
                    <Input
                      label="Username"
                      name="hintUsername"
                      autoComplete="username"
                      placeholder="Your AX Chat username"
                      value={hintUsername}
                      onChange={(event) => {
                        setHintUsername(event.target.value.trim().replace(/^@/, '').toLowerCase());
                        setHintResult(null);
                        setHintError(null);
                        setHintFieldError(null);
                      }}
                      leftIcon={<AtSign className="h-4 w-4" />}
                      error={hintFieldError ?? undefined}
                    />
                    <Button type="submit" className="w-full" loading={submitting} disabled={!isConfigured}>
                      Show Password Hints
                    </Button>
                  </form>
                  {hintError && (
                    <p role="alert" className="text-xs text-[var(--danger)]">{hintError}</p>
                  )}
                  {hintResult !== null && (
                    <div className="space-y-3" aria-live="polite">
                      {hintResult.length > 0 ? (
                        <ol className="space-y-2">
                          {hintResult.map((hint, index) => (
                            <li
                              key={`${index}-${hint}`}
                              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm leading-relaxed"
                            >
                              <span className="mr-2 text-xs font-semibold text-[var(--brand)]">0{index + 1}</span>
                              {hint}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-secondary)]">
                          No password hints are configured for this username, or the username could not be found.
                        </p>
                      )}
                    </div>
                  )}
                  <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
                    <p className="text-sm font-semibold">Still can’t remember your password?</p>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      AX Chat does not provide password recovery. If you cannot remember your password and have no valid trusted session, you may need to create a new account. Existing account data is not transferred to a new identity. Any data encrypted solely with lost device-held keys cannot be decrypted.
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      Anyone who knows your username may be able to request your hints. Never use them as secrets.
                    </p>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium">
                      <button type="button" onClick={() => switchMode('signin')} className="text-[var(--brand)] hover:underline">
                        Back to Login
                      </button>
                      <button type="button" onClick={() => switchMode('signup')} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                        Return to Create Account
                      </button>
                    </div>
                  </div>
                </section>
              ) : (
                <section key={mode} className="auth-screen-enter space-y-6" aria-labelledby="auth-title">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--brand)]">
                      {mode === 'signin' ? 'Your space is waiting' : 'Start with a username'}
                    </p>
                    <h2 id="auth-title" className="text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">
                      {mode === 'signin' ? 'Welcome back.' : 'Create your account.'}
                    </h2>
                    <p className="max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
                      {mode === 'signin'
                        ? 'Enter your username and password to continue.'
                        : 'Choose a username and password. No email or phone number is required.'}
                    </p>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    <Input
                      label="Username"
                      name="username"
                      autoComplete="username"
                      placeholder="e.g. alex_m"
                      value={username}
                      onChange={(event) => setUsername(event.target.value.trim().replace(/^@/, '').toLowerCase())}
                      leftIcon={<AtSign className="h-4 w-4" />}
                      error={fieldErrors.username}
                      hint={
                        mode === 'signup'
                          ? availability === 'checking'
                            ? 'Checking username availability…'
                            : availability === 'available'
                              ? 'Username is available.'
                              : availability === 'unavailable'
                                ? 'Username is taken or could not be verified.'
                                : '3–24 characters: lowercase letters, numbers, and underscores.'
                          : undefined
                      }
                    />
                    <div className="space-y-2">
                      <Input
                        label="Password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        leftIcon={<Lock className="h-4 w-4" />}
                        error={fieldErrors.password}
                        rightSlot={
                          <button
                            type="button"
                            onClick={() => setShowPassword((visible) => !visible)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        }
                      />
                      {mode === 'signup' && <PasswordStrengthIndicator password={password} />}
                    </div>

                    {mode === 'signup' && (
                      <>
                        <Input
                          label="Confirm Password"
                          name="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Re-enter your password"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          error={fieldErrors.confirmPassword}
                          rightSlot={
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword((visible) => !visible)}
                              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                              aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                            >
                              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          }
                        />
                        {confirmPassword && password !== confirmPassword && (
                          <p className="-mt-3 text-xs text-[var(--danger)]" role="status">Passwords do not match.</p>
                        )}
                        <PasswordHintFields
                          value={passwordHints}
                          onChange={setPasswordHints}
                          idPrefix="signup-password-hint"
                        />
                        {fieldErrors.passwordHints && (
                          <p className="text-xs text-[var(--danger)]" role="alert">{fieldErrors.passwordHints}</p>
                        )}
                        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                          AX Chat cannot reset forgotten passwords. A new account will not inherit existing account data. AX Chat does not currently provide end-to-end encryption; message content and uploaded media are stored by the service.
                        </div>
                      </>
                    )}

                    {formError && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-control)] border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
                      >
                        {formError}
                      </div>
                    )}
                    <Button
                      type="submit"
                      size="lg"
                      loading={submitting}
                      disabled={!isConfigured || (mode === 'signup' && availability === 'unavailable')}
                      className="w-full"
                    >
                      {mode === 'signin' ? 'Log In' : 'Create Account'}
                    </Button>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('hints')}
                        className="block w-full pt-1 text-center text-xs font-medium text-[var(--brand)] hover:underline"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </form>

                  <div className="border-t border-[var(--border-subtle)] pt-5 text-center text-sm text-[var(--text-secondary)]">
                    {mode === 'signin' ? (
                      <>
                        New to AX Chat?{' '}
                        <button type="button" onClick={() => switchMode('signup')} className="font-semibold text-[var(--brand)] hover:underline">
                          Create Account
                        </button>
                      </>
                    ) : (
                      <>
                        Already have an account?{' '}
                        <button type="button" onClick={() => switchMode('signin')} className="font-semibold text-[var(--brand)] hover:underline">
                          Log In
                        </button>
                      </>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
          <footer className="mx-auto w-full max-w-[460px] text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
            Password hints are optional and may be visible to anyone who knows your username. They never reset or reveal your password. AX Chat does not currently provide end-to-end encryption.
          </footer>
        </main>
      </div>
    </div>
  );
}
