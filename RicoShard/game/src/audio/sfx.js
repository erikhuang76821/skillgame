// 折光's sound effects, synthesised (knowledge-base/14): oscillators + noise + envelopes, 0 bytes of audio.
// Render layer only — play() is called from sim events, never the other way round.
// A recipe is a list of layers; every number lives in RECIPES so sounds are tuned like FEEL.
//   osc:   { type: 'osc', wave, f0, f1 (end freq), dur, attack, gain, delay?, filter? }
//   noise: { type: 'noise', dur, attack, gain, delay?, filter: { type, f0, f1?, q? } }
export const RECIPES = {
  // the light leaves the lantern: a soft rising whistle
  fire: [
    { type: 'osc', wave: 'sine', f0: 520, f1: 1040, dur: 0.12, attack: 0.004, gain: 0.22 },
    { type: 'noise', dur: 0.08, attack: 0.002, gain: 0.10, filter: { type: 'bandpass', f0: 2600, f1: 5200, q: 1.5 } },
  ],
  // a glassy ping off a mirror or a wall; pitch rises with each bounce of the shot
  bounce: [
    { type: 'osc', wave: 'triangle', f0: 1175, f1: 1175, dur: 0.11, attack: 0.001, gain: 0.20 },
    { type: 'osc', wave: 'sine', f0: 2350, f1: 2350, dur: 0.07, attack: 0.001, gain: 0.07 },
  ],
  // a jelly crystal pops; pitch rises one scale step per block of the same shot
  break: [
    { type: 'osc', wave: 'sine', f0: 660, f1: 990, dur: 0.09, attack: 0.002, gain: 0.30 },
    { type: 'osc', wave: 'triangle', f0: 1320, f1: 1980, dur: 0.14, attack: 0.003, gain: 0.12, delay: 0.015 },
    { type: 'noise', dur: 0.05, attack: 0.001, gain: 0.14, filter: { type: 'highpass', f0: 3500 } },
  ],
  fizzle: [
    { type: 'noise', dur: 0.16, attack: 0.004, gain: 0.14, filter: { type: 'bandpass', f0: 1800, f1: 500, q: 1.5 } },
  ],
  // the shot broke nothing: a short, low "no"
  whiff: [
    { type: 'osc', wave: 'triangle', f0: 233, f1: 175, dur: 0.16, attack: 0.004, gain: 0.20, filter: { type: 'lowpass', f0: 1200 } },
  ],
  descend: [
    { type: 'osc', wave: 'sine', f0: 150, f1: 95, dur: 0.14, attack: 0.004, gain: 0.26 },
    { type: 'noise', dur: 0.06, attack: 0.002, gain: 0.08, filter: { type: 'lowpass', f0: 700 } },
  ],
  // blocks reached the last two rows
  danger: [
    { type: 'osc', wave: 'square', f0: 392, f1: 392, dur: 0.08, attack: 0.002, gain: 0.10, filter: { type: 'lowpass', f0: 1800 } },
    { type: 'osc', wave: 'square', f0: 392, f1: 392, dur: 0.08, attack: 0.002, gain: 0.10, delay: 0.13, filter: { type: 'lowpass', f0: 1800 } },
  ],
  stageClear: [
    { type: 'osc', wave: 'triangle', f0: 659, f1: 659, dur: 0.10, attack: 0.002, gain: 0.20 },
    { type: 'osc', wave: 'triangle', f0: 784, f1: 784, dur: 0.10, attack: 0.002, gain: 0.20, delay: 0.08 },
    { type: 'osc', wave: 'triangle', f0: 1047, f1: 1047, dur: 0.22, attack: 0.002, gain: 0.22, delay: 0.16 },
  ],
  bonus: [
    { type: 'osc', wave: 'sine', f0: 1320, f1: 1480, dur: 0.05, attack: 0.001, gain: 0.16 },
  ],
  stageStart: [
    { type: 'noise', dur: 0.18, attack: 0.03, gain: 0.10, filter: { type: 'bandpass', f0: 500, f1: 1600, q: 1 } },
  ],
  win: [
    { type: 'osc', wave: 'triangle', f0: 523, f1: 523, dur: 0.12, attack: 0.002, gain: 0.2 },
    { type: 'osc', wave: 'triangle', f0: 659, f1: 659, dur: 0.12, attack: 0.002, gain: 0.2, delay: 0.1 },
    { type: 'osc', wave: 'triangle', f0: 784, f1: 784, dur: 0.12, attack: 0.002, gain: 0.2, delay: 0.2 },
    { type: 'osc', wave: 'triangle', f0: 1047, f1: 1047, dur: 0.4, attack: 0.002, gain: 0.24, delay: 0.3 },
  ],
  lose: [
    { type: 'osc', wave: 'triangle', f0: 392, f1: 370, dur: 0.18, attack: 0.004, gain: 0.2 },
    { type: 'osc', wave: 'triangle', f0: 294, f1: 262, dur: 0.36, attack: 0.004, gain: 0.2, delay: 0.16 },
  ],
  click: [
    { type: 'osc', wave: 'sine', f0: 1200, f1: 900, dur: 0.03, attack: 0.001, gain: 0.12 },
  ],
  nudge: [
    { type: 'osc', wave: 'sine', f0: 900, f1: 900, dur: 0.02, attack: 0.001, gain: 0.06 },
  ],
};

/** Pitch for the n-th block of one shot (n from 1): up a major pentatonic scale, capped at two octaves. */
const PENTA = [0, 2, 4, 7, 9];
export const breakPitch = n => { const k = Math.min(Math.max(n - 1, 0), 10); return 2 ** ((12 * Math.floor(k / 5) + PENTA[k % 5]) / 12); };
/** Pitch for the n-th bounce of one shot (n from 1): a whole tone per bounce. */
export const bouncePitch = n => 2 ** (Math.min(Math.max(n - 1, 0), 6) / 6);

/** Pitch multiplier for a combo: one semitone per step, capped (rising pitch = rising tension). */
export const comboPitch = (combo, cap = 12) => 2 ** (Math.min(Math.max(combo - 1, 0), cap) / 12);

const noiseBuffers = new WeakMap();
function noiseBuffer(ctx) {
  let b = noiseBuffers.get(ctx);
  if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 0x2545f491;
  for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = (s >>> 0) / 2147483648 - 1; }
  noiseBuffers.set(ctx, b);
  return b;
}

/**
 * Schedule `recipe` on any BaseAudioContext (live or OfflineAudioContext) at time `when`.
 * @returns end time (s)
 */
export function scheduleRecipe(ctx, dest, recipe, when, { pitch = 1, gain = 1 } = {}) {
  let end = when;
  for (const L of recipe) {
    const t = when + (L.delay ?? 0), stop = t + L.dur;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(L.gain * gain, t + (L.attack ?? 0.002));
    env.gain.exponentialRampToValueAtTime(0.0001, stop);
    let src;
    if (L.type === 'osc') {
      src = ctx.createOscillator();
      src.type = L.wave;
      src.frequency.setValueAtTime(L.f0 * pitch, t);
      if (L.f1 && L.f1 !== L.f0) src.frequency.exponentialRampToValueAtTime(L.f1 * pitch, stop);
    } else {
      src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx);
      src.playbackRate.value = pitch;
    }
    let out = src;
    if (L.filter) {
      const f = ctx.createBiquadFilter();
      f.type = L.filter.type;
      f.frequency.setValueAtTime(L.filter.f0 * pitch, t);
      if (L.filter.f1) f.frequency.exponentialRampToValueAtTime(L.filter.f1 * pitch, stop);
      if (L.filter.q) f.Q.value = L.filter.q;
      src.connect(f);
      out = f;
    }
    out.connect(env).connect(dest);
    src.start(t);
    src.stop(stop + 0.02);
    end = Math.max(end, stop);
  }
  return end;
}

/** Render a recipe offline (tests, previews, exporting to a file if a platform needs one). */
export async function renderOffline(recipe, opts = {}, sampleRate = 22050) {
  const len = Math.ceil(sampleRate * (Math.max(...recipe.map(L => (L.delay ?? 0) + L.dur)) + 0.05));
  const ctx = new OfflineAudioContext(1, len, sampleRate);
  scheduleRecipe(ctx, ctx.destination, recipe, 0, opts);
  return (await ctx.startRendering()).getChannelData(0);
}

export class Sfx {
  /** @param o { volume 0..1, maxVoices, variation: ± random pitch spread (render-only randomness is fine) } */
  constructor({ volume = 0.6, maxVoices = 12, variation = 0.04 } = {}) {
    this.volume = volume; this.maxVoices = maxVoices; this.variation = variation;
    this.ctx = null; this.master = null; this.voices = 0;
    try { this.muted = localStorage.getItem('sfx-muted') === '1'; } catch { this.muted = false; }
  }

  /** Call from the first user gesture (pointerdown / keydown): browsers start audio only after one. */
  unlock() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      // Gentle limiter so stacked hits never clip.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.ratio.value = 8;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
    try { localStorage.setItem('sfx-muted', m ? '1' : '0'); } catch { /* storage may be blocked */ }
  }

  /** Output latency in ms (feeds the calibration test of knowledge-base/13). */
  get latencyMs() { return this.ctx ? ((this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0)) * 1000 : 0; }

  play(name, { pitch = 1, gain = 1 } = {}) {
    const recipe = RECIPES[name];
    if (!recipe || !this.ctx || this.muted || this.ctx.state !== 'running' || this.voices >= this.maxVoices) return;
    const p = pitch * (1 + (Math.random() * 2 - 1) * this.variation);
    const end = scheduleRecipe(this.ctx, this.master, recipe, this.ctx.currentTime, { pitch: p, gain });
    this.voices++;
    setTimeout(() => { this.voices--; }, (end - this.ctx.currentTime) * 1000 + 30);
  }
}
