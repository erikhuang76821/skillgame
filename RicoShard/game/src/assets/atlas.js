// 折光's whole art set, drawn at boot with Canvas 2D: one small atlas and one background. No image files.
// Direction v2 (art/art_spec.md): rounded cartoon shapes, one dark outline, warm paper background.
// Recipes and sizes: art/art_spec.md §3; registered in art/manifest.json. No Pixi here: the render layer wraps the
// canvases into textures, and the preview page (preview.html) draws from the same canvases.
// Tiles tinted at run time (block, shard, dot, ring, beam, dash, line) are drawn pale; the others use palette.js.
import { BG, EMITTER, INK, MIRROR } from './palette.js';

export const ATLAS_W = 256, ATLAS_H = 256;

/** Frame rectangles in atlas pixels. `block` covers one cell (CELL = 90); `mirror` lies along a cell's top edge. */
export const FRAMES = Object.freeze({
  block:     { x: 2,  y: 2,   w: 90, h: 90 },   // tinted body
  blockFace: { x: 96, y: 2,   w: 90, h: 90 },   // untinted, drawn over the body: gloss, eyes, mouth
  mirror:    { x: 2,  y: 96,  w: 90, h: 16 },
  beamGlow:  { x: 2,  y: 116, w: 8,  h: 16 },   // stretched along x: the coloured band of the beam
  beamCore:  { x: 14, y: 116, w: 8,  h: 8 },
  dash:      { x: 26, y: 116, w: 12, h: 12 },   // preview line bead
  shard:     { x: 42, y: 116, w: 16, h: 16 },
  dot:       { x: 62, y: 116, w: 24, h: 24 },   // round spark
  line:      { x: 90, y: 116, w: 8,  h: 8 },    // solid: bottom line, flat fills
  ring:      { x: 2,  y: 146, w: 64, h: 64 },
  emitter:   { x: 70, y: 146, w: 84, h: 84 },
  // light and shadow (art_spec §3.2): all plain sprites from this atlas, no filter
  shadow:    { x: 158, y: 96,  w: 96, h: 96 },  // soft drop shadow under a block; untinted
  beamHalo:  { x: 190, y: 2,   w: 8,  h: 64 },  // stretched along x: the wide soft light around the beam
  glow:      { x: 202, y: 2,   w: 52, h: 52 },  // soft round light: bounce flash, emitter pool, break flash
  sparkle:   { x: 202, y: 56,  w: 36, h: 36 },  // four-point glint
});

const grey = (v, a = 1) => `rgba(${v}, ${v}, ${v}, ${a})`;
const BLOCK_INSET = 6, BLOCK_R = 18;

function block(g, { x, y, w }) {
  const m = BLOCK_INSET, s = w - 2 * m;
  g.translate(x + m, y + m);
  // body: lit from the upper left, so it darkens towards the lower right
  const body = g.createLinearGradient(0, 0, s * 0.7, s);
  body.addColorStop(0, grey(255)); body.addColorStop(0.55, grey(236)); body.addColorStop(1, grey(206));
  g.beginPath(); g.roundRect(0, 0, s, s, BLOCK_R); g.fillStyle = body; g.fill();
  g.save(); g.clip();
  // core shadow: a darker band along the bottom and right
  g.fillStyle = grey(176); g.beginPath(); g.roundRect(-s * 0.2, s * 0.74, s * 1.5, s * 0.6, BLOCK_R); g.fill();
  g.fillStyle = grey(210); g.fillRect(s * 0.87, 0, s * 0.2, s * 0.76);
  // light passing through the jelly: a brighter pool low in the body, and a thin bounce light along the bottom edge
  const inner = g.createRadialGradient(s * 0.42, s * 0.66, 2, s * 0.42, s * 0.66, s * 0.42);
  inner.addColorStop(0, grey(255, 0.55)); inner.addColorStop(1, grey(255, 0));
  g.fillStyle = inner; g.fillRect(0, 0, s, s);
  g.strokeStyle = grey(255, 0.5); g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(s * 0.22, s - 7); g.lineTo(s * 0.70, s - 7); g.stroke();
  g.restore();
  g.beginPath(); g.roundRect(0, 0, s, s, BLOCK_R); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
}

function blockFace(g, { x, y, w }) {
  const m = BLOCK_INSET, s = w - 2 * m;
  g.translate(x + m, y + m);
  // rim light: a bright line just inside the outline on the lit side (top and left), fading out along each edge
  g.save(); g.beginPath(); g.roundRect(0, 0, s, s, BLOCK_R); g.clip();
  const rim = g.createLinearGradient(0, 0, s * 0.8, s * 0.8);
  rim.addColorStop(0, 'rgba(255, 255, 255, 0.85)'); rim.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
  g.strokeStyle = rim; g.lineWidth = 3; g.beginPath(); g.roundRect(4.5, 4.5, s - 9, s - 9, BLOCK_R - 4); g.stroke();
  // occlusion: a soft dark corner on the unlit side
  const occ = g.createRadialGradient(s, s, s * 0.1, s, s, s * 0.75);
  occ.addColorStop(0, 'rgba(43, 47, 85, 0.22)'); occ.addColorStop(1, 'rgba(43, 47, 85, 0)');
  g.fillStyle = occ; g.fillRect(0, 0, s, s);
  g.restore();
  // specular: a soft-edged blob, a hard hot spot inside it, and a small dot beside it
  const spec = g.createRadialGradient(s * 0.30, s * 0.22, 0, s * 0.30, s * 0.22, s * 0.2);
  spec.addColorStop(0, 'rgba(255, 255, 255, 0.95)'); spec.addColorStop(0.55, 'rgba(255, 255, 255, 0.7)'); spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = spec; g.beginPath(); g.ellipse(s * 0.30, s * 0.22, s * 0.19, s * 0.09, -0.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.beginPath(); g.ellipse(s * 0.27, s * 0.205, s * 0.07, s * 0.032, -0.5, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(s * 0.52, s * 0.15, s * 0.035, 0, Math.PI * 2); g.fill();
  // blush under the eyes
  for (const bx of [0.2, 0.8]) { g.fillStyle = 'rgba(255, 120, 140, 0.28)'; g.beginPath(); g.ellipse(s * bx, s * 0.63, s * 0.07, s * 0.04, 0, 0, Math.PI * 2); g.fill(); }
  // face: two eyes with a catch-light and a small smile
  for (const ex of [0.34, 0.66]) {
    g.fillStyle = INK; g.beginPath(); g.ellipse(s * ex, s * 0.52, s * 0.055, s * 0.075, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.9)'; g.beginPath(); g.arc(s * ex + 2, s * 0.49, 2, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = INK; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.arc(s * 0.5, s * 0.60, s * 0.09, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
}

function mirror(g, { x, y, w, h }) {
  const x0 = x + 4, bw = w - 8, y0 = y + 2, bh = h - 4, r = 6;
  const v = g.createLinearGradient(0, y0, 0, y0 + bh);
  // polished metal: bright sky band, a hard darker horizon, then the lighter ground reflection
  v.addColorStop(0, MIRROR.top); v.addColorStop(0.42, MIRROR.base); v.addColorStop(0.5, MIRROR.edge); v.addColorStop(0.62, MIRROR.base); v.addColorStop(1, MIRROR.top);
  g.beginPath(); g.roundRect(x0, y0, bw, bh, r); g.fillStyle = v; g.fill();
  // slanted glints: with the outline, the mark that reads as "mirror" without relying on colour
  g.save(); g.clip(); g.strokeStyle = 'rgba(255, 255, 255, 0.95)'; g.lineCap = 'butt';
  for (const [gx, lw] of [[0.24, 5], [0.34, 2.5], [0.72, 4]]) { const px = x0 + bw * gx; g.lineWidth = lw; g.beginPath(); g.moveTo(px + 7, y0 - 2); g.lineTo(px - 7, y0 + bh + 2); g.stroke(); }
  g.restore();
  g.beginPath(); g.roundRect(x0, y0, bw, bh, r); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
}

function beamGlow(g, { x, y, w, h }) {   // a solid band with slightly soft edges
  const v = g.createLinearGradient(0, y, 0, y + h);
  v.addColorStop(0, grey(255, 0)); v.addColorStop(0.2, grey(255, 1)); v.addColorStop(0.8, grey(255, 1)); v.addColorStop(1, grey(255, 0));
  g.fillStyle = v; g.fillRect(x, y, w, h);
}
function beamCore(g, { x, y, w, h }) {
  const v = g.createLinearGradient(0, y, 0, y + h);
  v.addColorStop(0, grey(255, 0)); v.addColorStop(0.25, grey(255, 1)); v.addColorStop(0.75, grey(255, 1)); v.addColorStop(1, grey(255, 0));
  g.fillStyle = v; g.fillRect(x, y, w, h);
}
function dash(g, { x, y, w }) { g.fillStyle = grey(255); g.beginPath(); g.arc(x + w / 2, y + w / 2, w / 2 - 1.5, 0, Math.PI * 2); g.fill(); }
function shard(g, { x, y, w, h }) {
  g.beginPath(); g.moveTo(x + w * 0.5, y + 2); g.lineTo(x + w - 2, y + h * 0.68); g.lineTo(x + w * 0.28, y + h - 2); g.lineTo(x + 2, y + h * 0.42); g.closePath();
  g.lineJoin = 'round'; g.fillStyle = grey(245); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
}
function dot(g, { x, y, w }) {
  const r = w / 2, v = g.createRadialGradient(x + r, y + r, 0, x + r, y + r, r);
  v.addColorStop(0, grey(255, 1)); v.addColorStop(0.6, grey(255, 1)); v.addColorStop(1, grey(255, 0));
  g.fillStyle = v; g.fillRect(x, y, w, w);
}
function ring(g, { x, y, w }) {
  const r = w / 2;
  g.beginPath(); g.arc(x + r, y + r, r - 5, 0, Math.PI * 2); g.strokeStyle = grey(255, 0.95); g.lineWidth = 6; g.stroke();
}
function emitter(g, { x, y, w }) {
  const c = w / 2, cx = x + c, cy = y + c, r = 24;
  // rays: short rounded strokes around the body
  g.lineCap = 'round';
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, c0 = Math.cos(a), s0 = Math.sin(a);
    g.beginPath(); g.moveTo(cx + c0 * (r + 7), cy + s0 * (r + 7)); g.lineTo(cx + c0 * (r + 13), cy + s0 * (r + 13));
    g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); g.strokeStyle = EMITTER.ray; g.lineWidth = 4; g.stroke();
  }
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = EMITTER.body; g.fill();
  g.save(); g.clip(); g.fillStyle = EMITTER.shade; g.beginPath(); g.arc(cx + 4, cy + 16, r, 0, Math.PI * 2); g.fill(); g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
  g.fillStyle = EMITTER.gloss; g.beginPath(); g.ellipse(cx - 9, cy - 12, 8, 4, -0.6, 0, Math.PI * 2); g.fill();
  for (const ex of [-8, 8]) { g.fillStyle = INK; g.beginPath(); g.ellipse(cx + ex, cy + 1, 3, 4.2, 0, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy + 6, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
}
function line(g, { x, y, w, h }) { g.fillStyle = grey(255); g.fillRect(x, y, w, h); }
function shadow(g, { x, y, w }) {   // drawn once with the canvas shadow blur at boot; in the game it is a plain sprite
  const m = 9, s = w - 2 * m;   // the block's own size (78), with room for the blur
  g.shadowColor = 'rgba(43, 47, 85, 0.55)'; g.shadowBlur = 9; g.shadowOffsetX = 0; g.shadowOffsetY = 0;
  g.fillStyle = 'rgba(43, 47, 85, 0.42)'; g.beginPath(); g.roundRect(x + m, y + m, s, s, BLOCK_R); g.fill();
}
function beamHalo(g, { x, y, w, h }) {
  const v = g.createLinearGradient(0, y, 0, y + h);
  v.addColorStop(0, grey(255, 0)); v.addColorStop(0.5, grey(255, 0.5)); v.addColorStop(1, grey(255, 0));
  g.fillStyle = v; g.fillRect(x, y, w, h);
}
function glow(g, { x, y, w }) {
  const r = w / 2, v = g.createRadialGradient(x + r, y + r, 0, x + r, y + r, r);
  v.addColorStop(0, grey(255, 0.9)); v.addColorStop(0.3, grey(255, 0.5)); v.addColorStop(1, grey(255, 0));
  g.fillStyle = v; g.fillRect(x, y, w, w);
}
function sparkle(g, { x, y, w }) {
  const c = w / 2, cx = x + c, cy = y + c, thin = 2.2;
  g.fillStyle = grey(255); g.beginPath();
  g.moveTo(cx, cy - c + 1); g.quadraticCurveTo(cx + thin, cy - thin, cx + c - 1, cy); g.quadraticCurveTo(cx + thin, cy + thin, cx, cy + c - 1);
  g.quadraticCurveTo(cx - thin, cy + thin, cx - c + 1, cy); g.quadraticCurveTo(cx - thin, cy - thin, cx, cy - c + 1); g.fill();
}

const DRAW = { block, blockFace, mirror, beamGlow, beamCore, dash, shard, dot, line, ring, emitter, shadow, beamHalo, glow, sparkle };

/** Draws the atlas. `makeCanvas(w, h)` lets a caller supply the canvas (default: a DOM canvas). */
export function bakeAtlas(makeCanvas = domCanvas) {
  const canvas = makeCanvas(ATLAS_W, ATLAS_H), g = canvas.getContext('2d');
  for (const [name, f] of Object.entries(FRAMES)) { g.save(); DRAW[name](g, f); g.restore(); }
  return { canvas, frames: FRAMES };
}

/** Draws the static background at world size: paper gradient, a dot at every cell corner, the three walls, the strip under the bottom line. */
export function bakeBackground({ width, height, cols, rows, cell, fieldTop, emitY }, makeCanvas = domCanvas) {
  const canvas = makeCanvas(width, height), g = canvas.getContext('2d'), bottom = fieldTop + rows * cell;
  const v = g.createLinearGradient(0, 0, 0, height);
  v.addColorStop(0, BG.top); v.addColorStop(0.55, BG.mid); v.addColorStop(1, BG.bottom);
  g.fillStyle = v; g.fillRect(0, 0, width, height);
  g.fillStyle = BG.below; g.fillRect(0, bottom, width, height - bottom);
  // the lantern lights the room from below: a warm pool around it that fades up the field
  const pool = g.createRadialGradient(width / 2, emitY, 10, width / 2, emitY, height * 0.62);
  pool.addColorStop(0, BG.light); pool.addColorStop(0.25, BG.lightMid); pool.addColorStop(1, BG.lightOff);
  g.fillStyle = pool; g.fillRect(0, 0, width, height);
  // corners fall off a little so the middle reads brighter
  const vig = g.createRadialGradient(width / 2, height * 0.55, height * 0.35, width / 2, height * 0.55, height * 0.78);
  vig.addColorStop(0, 'rgba(43, 47, 85, 0)'); vig.addColorStop(1, BG.vignette);
  g.fillStyle = vig; g.fillRect(0, 0, width, height);
  // paper grain: fixed speckles from a hash, so every boot draws the same picture
  for (let i = 0; i < 2600; i++) {
    const h = Math.imul(i + 1, 2654435761) >>> 0, px = h % width, py = (Math.imul(h ^ (h >>> 15), 2246822519) >>> 0) % height;
    g.fillStyle = (h >>> 9) & 1 ? BG.grainDark : BG.grainLight; g.fillRect(px, py, 2, 2);
  }
  g.fillStyle = BG.dots;
  for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) { g.beginPath(); g.arc(c * cell, fieldTop + r * cell, 3, 0, Math.PI * 2); g.fill(); }
  // walls the light bounces off: top, left, right (the side walls end at the emitter's height, where the light leaves)
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = () => { g.beginPath(); g.moveTo(4, emitY); g.lineTo(4, fieldTop - 4); g.lineTo(width - 4, fieldTop - 4); g.lineTo(width - 4, emitY); };
  // the frame casts a soft shadow into the field (top and both sides); the bottom line gets a contact shadow
  const cast = (x0, y0, x1, y1, rx, ry, rw, rh) => { const c = g.createLinearGradient(x0, y0, x1, y1); c.addColorStop(0, BG.cast); c.addColorStop(1, 'rgba(43, 47, 85, 0)'); g.fillStyle = c; g.fillRect(rx, ry, rw, rh); };
  cast(0, fieldTop, 0, fieldTop + 26, 0, fieldTop, width, 26);
  cast(8, 0, 26, 0, 8, fieldTop, 18, emitY - fieldTop); cast(width - 8, 0, width - 26, 0, width - 26, fieldTop, 18, emitY - fieldTop);
  cast(0, bottom, 0, bottom + 22, 0, bottom, width, 22);
  path(); g.strokeStyle = BG.wall; g.lineWidth = 8; g.stroke();
  path(); g.strokeStyle = BG.wallLight; g.lineWidth = 2; g.stroke();
  return canvas;
}

function domCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
