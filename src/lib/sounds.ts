/**
 * Soft feedback sounds made with the browser's own audio (no files to download, nothing to load).
 * Very quiet on purpose. Customers can switch them off with the speaker button (remembered in this browser).
 * Browsers only allow audio after a tap, which is exactly when these play; anything blocked is silently skipped.
 */
export type SoundName = 'add' | 'success' | 'notify' | 'remove';
const KEY = 'florida-sound';
let ctx: AudioContext | null = null;

export function soundOn(): boolean { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function setSoundOn(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ } try { window.dispatchEvent(new Event('florida-sound')); } catch { /* ignore */ } }

// notes: [frequency Hz, start s, length s]
const TUNES: Record<SoundName, [number, number, number][]> = {
  add: [[880, 0, 0.07], [1320, 0.05, 0.09]],                                   // small "tick-tick" up
  remove: [[660, 0, 0.07], [440, 0.05, 0.09]],                                 // small step down
  notify: [[988, 0, 0.1], [1319, 0.1, 0.16]],                                  // soft two-note ping
  success: [[523, 0, 0.11], [659, 0.1, 0.11], [784, 0.2, 0.11], [1047, 0.3, 0.22]],   // little rising tune for "order placed"
};

export function playSound(name: SoundName) {
  try {
    if (typeof window === 'undefined' || !soundOn()) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && name !== 'success') return;
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return;
    ctx = ctx || new AC(); if (ctx!.state === 'suspended') ctx!.resume().catch(() => {});
    const c = ctx!; const t0 = c.currentTime + 0.005;
    for (const [f, at, len] of TUNES[name]) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.08, t0 + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g); g.connect(c.destination); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
    }
  } catch { /* sound is a nicety: never let it break a click */ }
}
