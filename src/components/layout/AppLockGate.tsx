import { useState, type FormEvent, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { AXChatLogo } from '../brand/AXChatLogo';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const APP_LOCK_KEY = 'axchat.applock.hash';

export async function hashPin(pin: string): Promise<string> {
  const buf = new TextEncoder().encode(`axchat:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getAppLockHash(): string | null {
  try {
    return localStorage.getItem(APP_LOCK_KEY);
  } catch {
    return null;
  }
}

export function setAppLockHash(hash: string | null): void {
  try {
    if (hash) localStorage.setItem(APP_LOCK_KEY, hash);
    else localStorage.removeItem(APP_LOCK_KEY);
  } catch {
    // ignore storage errors
  }
}

export function AppLockGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState<boolean>(() => Boolean(getAppLockHash()));
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!locked) return <>{children}</>;

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    const expected = getAppLockHash();
    if (!expected) {
      setLocked(false);
      return;
    }
    const candidate = await hashPin(pin.trim());
    if (candidate === expected) {
      setLocked(false);
      setPin('');
      setError(null);
    } else {
      setError('Incorrect PIN. Try again.');
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div className="w-full max-w-sm rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-lg space-y-5">
        <div className="flex justify-center">
          <AXChatLogo size="md" />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold">AXChat Locked</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Enter your device App Lock PIN to unlock this screen.
          </p>
        </div>
        <form onSubmit={handleUnlock} className="space-y-3 text-left">
          <Input
            type="password"
            inputMode="numeric"
            autoFocus
            placeholder="4–6 digit PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            error={error ?? undefined}
          />
          <Button type="submit" className="w-full" disabled={pin.length < 4}>
            Unlock
          </Button>
        </form>
      </div>
    </div>
  );
}
