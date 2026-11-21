/**
 * Official cries are played from the self-hosted OGG files.
 * Short UI sound effects are synthesised with WebAudio (no external sound asset needed).
 */
import { cryUrl } from '../lib/assets';

const read = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage unavailable */
  }
};

/** The synthesised effects are written loud: this brings the slider's 100 % to a comfortable level */
const EFFECTS_SCALE = 0.4;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = read('muted', '0') === '1';
/** 0..1 */
let effectsVolume = Number(read('vol2-effects', '0.25'));
let criesVolume = Number(read('vol2-cries', '0.25'));

/** All synthesised effects go through one master gain so the volume applies instantly */
const audio = () => {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = effectsVolume * EFFECTS_SCALE;
    // A soft limiter so that stacked effects (hit + cry + jingle) never get harsh
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -24;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
  }
  return ctx;
};
const out = () => (audio(), master!);

/** For the music player: the shared audio context and the master output (volume slider, limiter) */
export const audioOut = () => ({ ctx: audio(), out: out() });
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  write('muted', m ? '1' : '0');
}
export const getVolumes = () => ({ effects: effectsVolume, cries: criesVolume });
export function setVolume(kind: 'effects' | 'cries', v: number) {
  const x = Math.max(0, Math.min(1, v));
  if (kind === 'effects') {
    effectsVolume = x;
    if (master) master.gain.value = x * EFFECTS_SCALE;
  } else criesVolume = x;
  write(`vol2-${kind}`, String(x));
}

/**
 * The official cry files are all recorded very loud (average level ~0.3 of full scale, peaks clipping) and not at the same level: each one is
 * measured once and played with a gain that brings it to the same loudness, never above full scale.
 */
const CRY_TARGET_RMS = 0.03;
const cryCache = new Map<number, Promise<{ buf: AudioBuffer; gain: number } | null>>();
function loadCry(id: number) {
  let p = cryCache.get(id);
  if (!p) {
    p = fetch(cryUrl(id))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('cry'))))
      .then((data) => audio().decodeAudioData(data))
      .then((buf) => {
        const d = buf.getChannelData(0);
        let sum = 0;
        let peak = 0;
        for (let i = 0; i < d.length; i++) {
          sum += d[i]! * d[i]!;
          peak = Math.max(peak, Math.abs(d[i]!));
        }
        const rms = Math.sqrt(sum / Math.max(1, d.length)) || CRY_TARGET_RMS;
        const gain = Math.min(CRY_TARGET_RMS / rms, 0.95 / Math.max(peak, 0.01), 3);
        return { buf, gain };
      })
      .catch(() => null);
    cryCache.set(id, p);
  }
  return p;
}

/** `volume` is the loudness asked by the caller (0..1) before the player's own cry volume */
export function playCry(id: number, volume = 0.5) {
  if (muted || criesVolume === 0) return;
  void loadCry(id).then((c) => {
    if (!c || muted) return;
    const ac = audio();
    const src = ac.createBufferSource();
    const g = ac.createGain();
    src.buffer = c.buf;
    // `volume` 0.5 and the default player volume give a comfortable level
    g.gain.value = c.gain * Math.min(1, volume * 2) * criesVolume * 2;
    src.connect(g).connect(ac.destination);
    src.start();
  });
}

function tone(
  freq: number,
  dur: number,
  opts: { type?: OscillatorType; vol?: number; delay?: number; slideTo?: number } = {},
) {
  if (muted || effectsVolume === 0) return;
  const c = audio();
  const t0 = c.currentTime + (opts.delay ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'square';
  o.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  g.gain.setValueAtTime(opts.vol ?? 0.08, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(out());
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, vol = 0.15, delay = 0) {
  if (muted || effectsVolume === 0) return;
  const c = audio();
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource();
  const g = c.createGain();
  g.gain.value = vol;
  s.buffer = buf;
  s.connect(g).connect(out());
  s.start(c.currentTime + delay);
}

export const sfx = {
  click: () => tone(880, 0.05, { vol: 0.04 }),
  /** pitch rises with `step` (combos, x10) */
  coin: (step = 0) => {
    const f = 988 * 2 ** (step / 12);
    tone(f, 0.08, { vol: 0.05 });
    tone(f * 1.335, 0.18, { vol: 0.05, delay: 0.07 });
  },
  drop: () => tone(300, 0.15, { type: 'triangle', slideTo: 120, vol: 0.15 }),
  shake: (step = 0) => {
    tone(220 + step * 40, 0.06, { type: 'triangle', vol: 0.15 });
    tone(160 + step * 40, 0.06, { type: 'triangle', vol: 0.12, delay: 0.08 });
  },
  pop: () => {
    noise(0.25, 0.2);
    tone(400, 0.3, { type: 'sawtooth', slideTo: 1600, vol: 0.06 });
  },
  reveal: (rank = 0) => {
    const base = 523 * 2 ** (rank / 6);
    [0, 4, 7, 12].forEach((s, i) =>
      tone(base * 2 ** (s / 12), 0.25, { type: 'square', vol: 0.05, delay: i * 0.07 }),
    );
  },
  shiny: () => {
    [0, 7, 12, 16, 19, 24].forEach((s, i) =>
      tone(1318 * 2 ** (s / 12), 0.3, { type: 'sine', vol: 0.07, delay: i * 0.06 }),
    );
  },
  fanfare: () => {
    const notes = [0, 0, 0, 4, 7, 4, 7, 12];
    notes.forEach((s, i) => tone(392 * 2 ** (s / 12), 0.2, { type: 'square', vol: 0.06, delay: i * 0.12 }));
  },
  error: () => tone(160, 0.2, { type: 'square', vol: 0.06 }),
  // ---- Ball opening ----
  /** Low heartbeat for the dramatic pause before a legendary */
  heartbeat: () => {
    tone(70, 0.12, { type: 'sine', vol: 0.35 });
    tone(60, 0.14, { type: 'sine', vol: 0.3, delay: 0.18 });
  },
  /** Light pillar rising */
  beam: (rank = 0) => tone(200 + rank * 40, 0.7, { type: 'sawtooth', slideTo: 1600 + rank * 300, vol: 0.04 }),
  /** NEW stamp hitting the screen */
  stamp: () => {
    noise(0.12, 0.25);
    tone(140, 0.15, { type: 'square', vol: 0.1 });
  },
  /** Ball pops open */
  ballOpen: () => {
    tone(1400, 0.08, { type: 'square', vol: 0.05 });
    tone(500, 0.5, { type: 'sawtooth', slideTo: 2200, vol: 0.05, delay: 0.05 });
  },
  /** Small tick when the Ball bounces on the ground */
  bounce: (step = 0) => tone(520 - step * 90, 0.06, { type: 'triangle', vol: 0.12 }),
  /** Short jingle for the best pulls */
  jingle: () => {
    const notes: [number, number][] = [
      [0, 0.12],
      [4, 0.12],
      [7, 0.12],
      [12, 0.28],
      [11, 0.12],
      [12, 0.12],
      [16, 0.5],
    ];
    let t = 0;
    for (const [s, d] of notes) {
      tone(523 * 2 ** (s / 12), d, { type: 'square', vol: 0.06, delay: t });
      tone(262 * 2 ** (s / 12), d, { type: 'triangle', vol: 0.05, delay: t });
      t += d;
    }
  },
  evolveTick: (speed: number) => tone(600 + speed * 60, 0.05, { type: 'sine', vol: 0.05 }),
};
