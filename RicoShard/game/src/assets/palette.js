// 折光 colours (art/art_spec.md §2). Art only: timings and sizes of effects live in fx/feel.js.
// Direction v2: warm, bright, rounded cartoon shapes with one dark outline colour (knowledge-base/07 §1: cosy / chibi).
// Rules behind the choices (RULE-ART-TW-TABOO): no large pure white or pure black, no red-and-gold casino look.
// Mirror faces are told apart by shape (an outlined silver plate on the edge), never by hue alone.

/** The one outline colour: dark indigo, never pure black. */
export const INK = '#2b2f55';

/** Background: warm cream paper, top to bottom; a peach strip under the bottom line. Never pure white. */
export const BG = Object.freeze({ top: '#f6ecd9', mid: '#f1e3cc', bottom: '#ecd8be', below: '#e2c7a6', dots: 'rgba(124, 120, 168, 0.30)', wall: '#7c78a8', wallLight: '#a9a5cf',
  light: 'rgba(255, 244, 190, 0.60)', lightMid: 'rgba(255, 240, 190, 0.26)', lightOff: 'rgba(255, 240, 190, 0)',
  vignette: 'rgba(43, 47, 85, 0.13)', cast: 'rgba(43, 47, 85, 0.16)', grainDark: 'rgba(120, 90, 60, 0.035)', grainLight: 'rgba(255, 255, 255, 0.10)' });

/** Crystal tint per stage (multiplied onto the pale block tile): candy colours that warm up as the stages rise. None is orange: orange is the beam and the warning line. */
export const STAGE_TINT = Object.freeze([0x4fd1b0, 0x57b8f5, 0x9a8cf7, 0xf582b8, 0xe85d75]);

/** Mirror face: a silver-blue plate. */
export const MIRROR = Object.freeze({ top: '#f1f9ff', base: '#a9c9e3', edge: '#6f97b8', lit: 0xfff3b0 });

/** The light: a sunbeam. Pale yellow core inside an orange band, drawn normally (no additive blend on a light background). */
export const BEAM = Object.freeze({ core: 0xfff6c2, glow: 0xff9a3c, preview: 0x2b2f55, whiff: 0x9a98b5, spark: 0xffd23f, halo: 0xffb347, glint: 0xffffff });

/** Bottom line: calm, then the warning colour when blocks reach the last two rows, then the flash on a loss. */
export const LINE = Object.freeze({ calm: 0x7c78a8, danger: 0xff9a3c, lost: 0xf25c5c });

/** Emitter: a small sun lantern. */
export const EMITTER = Object.freeze({ body: '#ffd23f', shade: '#ffb02e', ray: '#ffb02e', gloss: '#fff6c2' });

export const css = n => '#' + n.toString(16).padStart(6, '0');
