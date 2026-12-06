import { useSyncExternalStore } from 'react';

/**
 * Synthesized sound effects (Web Audio only, no files). Short and clean: card-shop arcade, not casino.
 * Sound is ON by default and the choice is remembered. Nothing plays before the first tap or key press,
 * which is also what unlocks the audio context on iPhone Safari.
 */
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
let master: GainNode | null = null;
/** Flips to true on the first real user gesture. Until then every play call is a no-op. */
let unlocked = false;

function context(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      // Audio blocked or unavailable: stay silent, never throw.
      return null;
    }
    // Moderate overall level, with a limiter so layered sounds never clip.
    master = ctx.createGain();
    master.gain.value = 0.55;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
  }
  return ctx;
}

/** Resumes the context and plays one silent sample: iOS only treats audio as allowed after both happen inside a gesture. */
/**
 * For the OBS overlay with ?sound=1 only: OBS browser sources may play audio without a tap, so skip the tap gate there.
 * On a phone the context still stays suspended until the first tap, and the global listeners below wake it.
 */
export function allowSoundWithoutTap() {
  unlocked = true;
  const c = context();
  if (c && c.state !== 'running') void c.resume().catch(() => undefined);
}

export function unlockAudio() {
  unlocked = true;
  const c = context();
  if (!c) return;
  if (c.state !== 'running') void c.resume().catch(() => undefined);
  try {
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  } catch {
    /* unlock is best effort */
  }
}
if (typeof window !== 'undefined') {
  // Not removed after the first tap: iOS suspends the context again when the tab is backgrounded.
  for (const evt of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(evt, unlockAudio, { passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && unlocked && ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  });
}

type Out = AudioNode;
const out = (): Out => master as GainNode;

function tone(c: AudioContext, freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine', endFreq?: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(out());
  osc.start(at);
  osc.stop(at + dur + 0.03);
}

/** Filtered noise burst. `sweepTo` slides the filter for whooshes and tears. */
function noise(c: AudioContext, at: number, dur: number, gain: number, kind: BiquadFilterType = 'lowpass', freq = 900, sweepTo?: number) {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  const g = c.createGain();
  const filter = c.createBiquadFilter();
  filter.type = kind;
  filter.frequency.setValueAtTime(freq, at);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
  g.gain.setValueAtTime(gain, at);
  src.buffer = buf;
  src.connect(filter).connect(g).connect(out());
  src.start(at);
}

function play(fn: (c: AudioContext, t: number) => void) {
  if (!enabled || !unlocked) return;
  const c = context();
  if (!c) return;
  if (c.state === 'running') {
    try {
      fn(c, c.currentTime + 0.01);
    } catch {
      /* a blocked or broken audio graph must never break the app */
    }
    return;
  }
  // Still waking up (first sound right after the first tap): play as soon as it is running.
  void c
    .resume()
    .then(() => {
      if (c.state === 'running' && enabled) {
        try {
          fn(c, c.currentTime + 0.01);
        } catch {
          /* ignore */
        }
      }
    })
    .catch(() => undefined);
}

const haptic = (pattern: number[]) => {
  if (!enabled) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* haptics unsupported */
  }
};

// Note frequencies (Hz)
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const B5 = 987.77;
const C6 = 1046.5;
const E6 = 1318.5;
const G6 = 1568;

/** Wallet connected: two soft rising notes. */
export const playConnect = () =>
  play((c, t) => {
    tone(c, E5, t, 0.22, 0.22, 'triangle');
    tone(c, B5, t + 0.12, 0.34, 0.22, 'triangle');
    tone(c, E6, t + 0.12, 0.34, 0.06, 'sine');
  });

/** Market is live: bright rising arpeggio. */
export const playGoLive = () =>
  play((c, t) => {
    [C5, E5, G5, C6].forEach((f, i) => tone(c, f, t + i * 0.08, 0.3, 0.2, 'triangle'));
    tone(c, G6, t + 0.3, 0.4, 0.06, 'sine');
  });

/** Bet placed: a short chip click. */
export const playBet = () =>
  play((c, t) => {
    tone(c, 720, t, 0.09, 0.22, 'triangle', 980);
    tone(c, 1460, t + 0.04, 0.12, 0.08, 'sine');
    noise(c, t, 0.04, 0.12, 'highpass', 3000);
  });

/** Countdown tick: `urgent` makes the final second higher-pitched. */
export const playTick = (urgent = false) => play((c, t) => tone(c, urgent ? 1480 : 1040, t, 0.07, 0.18, 'triangle'));

/** Betting locked: a short mechanical clunk. */
export const playLock = () =>
  play((c, t) => {
    tone(c, 240, t, 0.18, 0.4, 'square', 110);
    tone(c, 90, t, 0.28, 0.35, 'sine', 55);
    noise(c, t, 0.06, 0.2, 'highpass', 2000);
    tone(c, 880, t + 0.12, 0.12, 0.1, 'triangle');
  });

/** Pack tear: a rising paper rip. */
export const playRip = () =>
  play((c, t) => {
    noise(c, t, 0.75, 0.3, 'bandpass', 700, 5200);
    noise(c, t + 0.05, 0.6, 0.18, 'highpass', 2500, 7000);
    tone(c, 300, t, 0.7, 0.05, 'sawtooth', 900);
  });

/** Card reveal: soft shimmer swell. */
export const playReveal = () =>
  play((c, t) => {
    [E5, G5, B5, E6, G6].forEach((f, i) => tone(c, f, t + i * 0.07, 0.5, 0.1, 'sine'));
    noise(c, t, 0.5, 0.06, 'highpass', 4000);
  });

/** Slab impact: sub-bass drop plus a noise thump. */
export const playImpact = () =>
  play((c, t) => {
    tone(c, 150, t, 0.7, 0.5, 'sine', 38);
    tone(c, 70, t, 0.5, 0.28, 'triangle', 30);
    noise(c, t, 0.35, 0.3);
  });

/** HIT: bright major stab. */
export const playHit = () =>
  play((c, t) => {
    tone(c, C5, t, 0.5, 0.2, 'triangle');
    tone(c, E5, t + 0.02, 0.5, 0.2, 'triangle');
    tone(c, G5, t + 0.04, 0.55, 0.2, 'triangle');
    tone(c, C6, t + 0.06, 0.6, 0.1, 'sine');
  });

/** BRICK: low dull thud with a falling tone. */
export const playBrick = () =>
  play((c, t) => {
    tone(c, 220, t, 0.45, 0.3, 'triangle', 90);
    tone(c, 110, t, 0.4, 0.3, 'sine', 55);
    noise(c, t, 0.12, 0.12);
  });

/** CHASE: the big one. Fast rising run, bright chord and a sub drop. Under 1.2s. */
export const playChase = () =>
  play((c, t) => {
    [C5, E5, G5, C6, E6, G6].forEach((f, i) => tone(c, f, t + i * 0.06, 0.42, 0.16, 'triangle'));
    [C6, E6, G6].forEach((f) => tone(c, f, t + 0.4, 0.7, 0.12, 'sine'));
    tone(c, 130, t + 0.38, 0.6, 0.35, 'sine', 50);
    noise(c, t + 0.38, 0.5, 0.1, 'highpass', 5000);
  });

/** Win screen: short upbeat fanfare. */
export const playWin = () =>
  play((c, t) => {
    [C5, E5, G5].forEach((f, i) => tone(c, f, t + i * 0.1, 0.22, 0.18, 'triangle'));
    tone(c, C6, t + 0.34, 0.6, 0.2, 'triangle');
    tone(c, E6, t + 0.34, 0.6, 0.1, 'sine');
    tone(c, G6, t + 0.42, 0.5, 0.07, 'sine');
  });

/** Loss screen: soft two-note fall, quiet on purpose. */
export const playLose = () =>
  play((c, t) => {
    tone(c, 392, t, 0.4, 0.1, 'sine');
    tone(c, 311, t + 0.22, 0.55, 0.1, 'sine');
  });

/** Claim success: two-note coin chime with a shimmer. */
export const playClaim = () =>
  play((c, t) => {
    tone(c, 988, t, 0.12, 0.16, 'square');
    tone(c, 1319, t + 0.1, 0.34, 0.16, 'square');
    tone(c, 1976, t + 0.1, 0.5, 0.07, 'sine');
    tone(c, 2637, t + 0.16, 0.5, 0.04, 'sine');
  });
/** Older name kept so existing call sites keep working. */
export const playCash = playClaim;

/** Error: two short low buzzes. */
export const playError = () =>
  play((c, t) => {
    tone(c, 190, t, 0.14, 0.2, 'sawtooth');
    tone(c, 160, t + 0.17, 0.2, 0.2, 'sawtooth');
  });

/** HIT/BRICK/CHASE banner slam: impact, the outcome sound and a haptic buzz. All respect the mute toggle. */
export const playBanner = (kind?: 'hit' | 'brick' | 'chase') => {
  if (!enabled) return;
  playImpact();
  if (kind === 'chase') playChase();
  else if (kind === 'hit') playHit();
  else if (kind === 'brick') playBrick();
  haptic([30, 40, 60]);
};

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
