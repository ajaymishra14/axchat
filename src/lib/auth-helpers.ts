const SYNTHETIC_DOMAIN = 'users.axchat.app';
const SESSION_KEY_STORAGE = 'axchat.device.session_key';

/**
 * Maps a unique AXChat username to a synthetic email used internally by
 * Supabase Auth so users never need a real email address or phone number.
 */
export function usernameToAuthEmail(username: string): string {
  const clean = username.trim().toLowerCase();
  return `${clean}@${SYNTHETIC_DOMAIN}`;
}

export function getOrCreateDeviceSessionKey(): string {
  try {
    const existing = localStorage.getItem(SESSION_KEY_STORAGE);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(SESSION_KEY_STORAGE, generated);
    return generated;
  } catch {
    return `ephemeral_${Date.now()}`;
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
