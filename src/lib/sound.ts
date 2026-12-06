import { useSyncExternalStore } from 'react';

/** Synthesized sound effects (WebAudio, no asset files). Sound is ON by default; the choice is remembered. */
const KEY = 'hitz:sound';
let enabled = (() => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
})();
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** Browsers (iOS especially) only allow audio after a user gesture, so resume on the first tap. */
export function unlockAudio() {
  const c = context();
  if (c && c.state !== 'running') void c.resume();
}
if (typeof window !== 'undefined') {
  for (const evt of ['pointerdown', 'touchend', 'keydown'] as const) {
    window.addEventListener(evt, unlockAudio, { passive: true });
  }
}

function tone(c: AudioContext, freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine', endFreq?: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

function noise(c: AudioContext, at: number, dur: number, gain: number) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  const g = c.createGain();
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(filter).connect(g).connect(c.destination);
  src.start(at);
}

function play(fn: (c: AudioContext, t: number) => void) {
  if (!enabled) return;
  const c = context();
  if (!c || c.state !== 'running') return;
  fn(c, c.currentTime + 0.01);
}

/** Countdown tick: `urgent` makes the final second higher-pitched. */
export const playTick = (urgent = false) =>
  play((c, t) => tone(c, urgent ? 1480 : 1040, t, 0.07, 0.18, 'triangle'));

/** Reveal impact: sub-bass drop plus a noise thump. */
export const playImpact = () =>
  play((c, t) => {
    tone(c, 150, t, 0.7, 0.55, 'sine', 38);
    tone(c, 70, t, 0.5, 0.3, 'triangle', 30);
    noise(c, t, 0.35, 0.35);
  });

/** Claim: two-note coin chime with a shimmer. */
export const playCash = () =>
  play((c, t) => {
    tone(c, 988, t, 0.12, 0.2, 'square');
    tone(c, 1319, t + 0.1, 0.34, 0.2, 'square');
    tone(c, 1976, t + 0.1, 0.5, 0.08, 'sine');
    tone(c, 2637, t + 0.16, 0.5, 0.05, 'sine');
  });

export function setSoundEnabled(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
  if (on) {
    unlockAudio();
    playTick();
  }
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useSoundEnabled = () =>
  useSyncExternalStore(
    subscribe,
    () => enabled,
    () => true,
  );
