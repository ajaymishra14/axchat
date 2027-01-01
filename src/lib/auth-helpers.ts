const SESSION_KEY_STORAGE = 'axchat.device.session_key';

export type PasswordHints = [string, string, string];

export interface PasswordStrength {
  score: number;
  label: 'Add a password' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  issues: string[];
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: 'Add a password', issues: [] };

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const score = Math.min(
    4,
    Number(password.length >= 8) +
      Number(password.length >= 12) +
      Number(hasLower && hasUpper) +
      Number(hasNumber || hasSymbol),
  );
  const issues: string[] = [];
  if (password.length < 12) issues.push('Use at least 12 characters');
  if (!hasLower || !hasUpper) issues.push('Mix upper- and lowercase letters');
  if (!hasNumber && !hasSymbol) issues.push('Add a number or symbol');

  const labels: PasswordStrength['label'][] = ['Add a password', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score, label: labels[score], issues };
}

export function normalizePasswordHints(hints: PasswordHints): PasswordHints {
  return [hints[0].trim(), hints[1].trim(), hints[2].trim()];
}

export function validatePasswordHints(hints: PasswordHints, password: string): string | null {
  for (const hint of hints) {
    if (hint.length > 160) return 'Each password hint must be 160 characters or fewer.';
    if (hint && password && hint.toLowerCase().includes(password.toLowerCase())) {
      return 'Password hints must not contain your password.';
    }
  }
  return null;
}

export function createSecureRandomToken(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure randomness is unavailable in this browser.');
  }
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function getOrCreateDeviceSessionKey(): string {
  let existing: string | null;
  try {
    existing = localStorage.getItem(SESSION_KEY_STORAGE);
  } catch {
    return `ephemeral_${createSecureRandomToken()}`;
  }
  if (existing) return existing;

  const generated = `sess_${createSecureRandomToken()}`;
  try {
    localStorage.setItem(SESSION_KEY_STORAGE, generated);
    return generated;
  } catch {
    return `ephemeral_${generated}`;
  }
}

export function getDeviceMetadata(): {
  deviceName: string;
  platform: string;
  userAgent: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let platform = 'web';
  let deviceName = 'Web Browser';

  if (/android/i.test(ua)) {
    platform = 'android';
    deviceName = 'Android Device';
  } else if (/iphone|ipad|ipod/i.test(ua)) {
    platform = 'ios';
    deviceName = 'iOS Device';
  } else if (/macintosh|mac os x/i.test(ua)) {
    platform = 'macos';
    deviceName = 'Mac Browser';
  } else if (/windows/i.test(ua)) {
    platform = 'windows';
    deviceName = 'Windows Browser';
  } else if (/linux/i.test(ua)) {
    platform = 'linux';
    deviceName = 'Linux Browser';
  }

  return {
    deviceName,
    platform,
    userAgent: ua.slice(0, 240),
  };
}
