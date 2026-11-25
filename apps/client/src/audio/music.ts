import { audioOut, isMuted } from './sfx';

/**
 * A short original chiptune loop for the welcome cinematic (the real Pokémon soundtrack is not included): a bright
 * square-wave melody over a triangle bass, 8 bars in C major. Played by a small look-ahead scheduler on the same
 * audio output as the effects, so the volume slider and the mute switch apply to it too.
 */
const BPM = 108;
const STEP = 60 / BPM / 2; // an eighth note
/** MIDI notes, one per eighth note (0 = rest), 8 bars of 8 */
const MELODY = [
  76, 0, 79, 0, 84, 0, 79, 0, 77, 0, 81, 0, 79, 77, 76, 0, 74, 0, 77, 0, 81, 0, 77, 0, 79, 0, 77, 76, 74, 0,
  0, 0, 76, 0, 79, 0, 84, 0, 88, 0, 86, 0, 84, 0, 81, 0, 77, 0, 79, 0, 77, 0, 76, 0, 74, 0, 72, 0, 0, 0, 0, 0,
  0, 0,
];
/** Bass root of each bar */
const ROOTS = [48, 53, 50, 55, 48, 53, 55, 48];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** A real music file dropped into public/assets/intro/ replaces the synthesised loop */
const FILES = ['/assets/intro/music.mp3', '/assets/intro/music.ogg', '/assets/intro/music.m4a'];
let el: HTMLAudioElement | null = null;
let fileChecked: Promise<string | null> | null = null;
const findFile = () =>
  (fileChecked ??= (async () => {
    for (const url of FILES) {
      try {
        const r = await fetch(url, { method: 'HEAD' });
        // The dev server answers 200 with the page for a missing file: only a real audio type counts
        if (r.ok && (r.headers.get('content-type') ?? '').startsWith('audio')) return url;
      } catch {
        /* offline */
      }
    }
    return null;
  })());

let timer: number | null = null;
let gain: GainNode | null = null;
let next = 0;
let step = 0;

function note(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  t: number,
  dur: number,
  type: OscillatorType,
  vol: number,
) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function schedule() {
  if (!gain) return;
  const { ctx } = audioOut();
  while (next < ctx.currentTime + 0.35) {
    if (!isMuted()) {
      const i = step % MELODY.length;
      const bar = Math.floor(i / 8);
      const m = MELODY[i]!;
      if (m) note(ctx, gain, hz(m), next, STEP * 1.8, 'square', 0.05);
      // Bass on the beat, its fifth on the off-beat
      if (i % 4 === 0) note(ctx, gain, hz(ROOTS[bar]! - 12), next, STEP * 3.6, 'triangle', 0.14);
      else if (i % 4 === 2) note(ctx, gain, hz(ROOTS[bar]! - 5), next, STEP * 1.6, 'triangle', 0.07);
    }
    next += STEP;
    step++;
  }
}

let running = false;
/** Each start / stop gets a number, so that a start that is still waiting (for its file) when the music is stopped and started again
 * does not go on to create a second player that nothing could stop */
let session = 0;
/** Final level of the background music: a recorded track is mastered louder than the synthesised loop */
const LEVEL_FILE = 0.03;
const LEVEL_SYNTH = 0.12;
/** `file`: a track to play instead of the introduction's one, with its own level (`level`, to match the loudness of the others) */
export function startMusic(file?: { url: string; level: number }) {
  if (running) return;
  running = true;
  const mine = ++session;
  const { ctx, out } = audioOut();
  void ctx.resume().catch(() => {});
  // Which music it is decides the level, so the fade-in goes straight to the right one (no loud start)
  void (file ? Promise.resolve(file.url) : findFile()).then((url) => {
    if (!running || mine !== session) return;
    gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(
      file ? file.level : url ? LEVEL_FILE : LEVEL_SYNTH,
      ctx.currentTime + 2.5,
    ); // slow fade in
    gain.connect(out);
    if (url) {
      el = new Audio(url);
      el.loop = true;
      ctx.createMediaElementSource(el).connect(gain);
      if (!isMuted()) void el.play().catch(() => {});
      return;
    }
    startSynth(ctx);
  });
}

function startSynth(ctx: AudioContext) {
  next = ctx.currentTime + 0.05;
  step = 0;
  timer = window.setInterval(schedule, 100);
}

/**
 * To call when the mute switch changes: a recorded track is paused when the sound is cut and (re)started when it comes back, which
 * covers the player who had cut the sound before the music began (the synthesised loop follows the switch by itself)
 */
export function syncMusicMute() {
  if (!el || !running) return;
  if (isMuted()) el.pause();
  else
    void audioOut()
      .ctx.resume()
      .then(() => el?.play().catch(() => {}));
}

/** Fades the music out, then stops it */
export function stopMusic(fadeSeconds = 1) {
  if (!running) return;
  running = false;
  session++;
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  const file = el;
  el = null;
  const g = gain;
  gain = null;
  if (!g) return;
  window.setTimeout(() => file?.pause(), fadeSeconds * 1000 + 100);
  const { ctx } = audioOut();
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + fadeSeconds);
  window.setTimeout(() => g.disconnect(), fadeSeconds * 1000 + 300);
}
