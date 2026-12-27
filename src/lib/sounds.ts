const SOUND_PREF_KEY = 'axchat.sounds.enabled';

export function isSoundsEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
}

export function setSoundsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

function playTone(freq: number, durationMs: number, volume = 0.08, type: OscillatorType = 'sine'): void {
  if (!isSoundsEnabled() || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    window.setTimeout(() => { void ctx.close(); }, durationMs + 100);
  } catch {
    // ignore autoplay restriction errors
  }
}

export function playMessageSound(): void {
  playTone(620, 90, 0.06, 'sine');
}

export function playCallChime(): void {
  playTone(523.25, 180, 0.08, 'triangle');
  window.setTimeout(() => playTone(659.25, 240, 0.08, 'triangle'), 200);
}
