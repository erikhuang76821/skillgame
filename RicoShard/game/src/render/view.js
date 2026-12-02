// 折光's scene: every sprite comes from the atlas baked at boot (assets/atlas.js) plus one background texture.
// Draws what the sim holds; never writes to it. Layer order, bottom to top:
//   background · bottom line · block shadows · blocks (body, face, mirrors) · preview beads · beam · effects · emitter
// One atlas, normal blend everywhere, no filter and no mask, so the layers batch together (gdd/10; measured in N8).
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { bakeAtlas, bakeBackground, FRAMES } from '../assets/atlas.js';
import { BEAM, LINE, STAGE_TINT } from '../assets/palette.js';
import { FEEL } from '../fx/feel.js';
import {
  BLOCK, CELL, COLS, ROWS, EMIT_X, EMIT_Y, FIELD_TOP, MAX_BOUNCES,
  FACE_TOP, FACE_RIGHT, FACE_BOTTOM, FACE_LEFT, hasMirror,
} from '../sim/sim.js';

export const WORLD_W = COLS * CELL, WORLD_H = 1280, BOTTOM = FIELD_TOP + ROWS * CELL;
const STRETCHED = new Set(['beamGlow', 'beamCore', 'beamHalo', 'line']);   // stretched far past their size: sample inside the frame
const FACES = [FACE_TOP, FACE_RIGHT, FACE_BOTTOM, FACE_LEFT];
const SHADOW_DX = 7, SHADOW_DY = 11;                                       // key light is upper left (art_spec §3.2)
const SEGMENTS = MAX_BOUNCES + 1;
const MIRROR_W = 80, MIRROR_H = 22, MIRROR_GAP = 1;                        // drawn size of a mirror plate (art_spec §1)
const FILL = 640;                                                          // background continued above and below the world

export function createView() {
  const source = Texture.from(bakeAtlas().canvas).source;
  const tex = {};
  for (const [name, f] of Object.entries(FRAMES)) {
    const inset = STRETCHED.has(name) ? 2 : 0;
    tex[name] = new Texture({ source, frame: new Rectangle(f.x + inset, f.y, f.w - 2 * inset, f.h) });
  }
  const sprite = (name, anchorX = 0.5, anchorY = 0.5) => { const s = new Sprite(tex[name]); s.anchor.set(anchorX, anchorY); return s; };

  const root = new Container();
  const bgTex = Texture.from(bakeBackground({ width: WORLD_W, height: WORLD_H, cols: COLS, rows: ROWS, cell: CELL, fieldTop: FIELD_TOP, emitY: EMIT_Y }));
  const bg = new Sprite(bgTex);
  // Screens taller than 9:16: the background's first and last pixel rows stretched outward, so there is no letterbox
  // seam. Same texture as the background, so they stay in its batch.
  const fill = (srcY, y) => { const s = new Sprite(new Texture({ source: bgTex.source, frame: new Rectangle(0, srcY, WORLD_W, 2) })); s.position.set(0, y); s.height = FILL; return s; };
  const fillTop = fill(0, -FILL), fillBottom = fill(WORLD_H - 2, WORLD_H);
  const line = sprite('line', 0, 0.5);
  line.position.set(0, BOTTOM); line.width = WORLD_W; line.height = 6; line.tint = LINE.calm;
  const board = new Container(), shadows = new Container(), blocks = new Container();
  board.addChild(shadows, blocks);
  const previewC = new Container(), beamC = new Container(), fxC = new Container(), emitterC = new Container();
  root.addChild(fillTop, fillBottom, bg, line, board, previewC, beamC, fxC, emitterC);

  // ---------- board: one slot per cell, shown or hidden by syncBoard ----------
  const cellsView = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const cx = (i % COLS) * CELL + CELL / 2, cy = FIELD_TOP + ((i / COLS) | 0) * CELL + CELL / 2;
    const shadow = sprite('shadow'); shadow.position.set(cx + SHADOW_DX, cy + SHADOW_DY);
    const c = new Container(); c.position.set(cx, cy);
    const body = sprite('block'), face = sprite('blockFace');
    const mirrors = FACES.map((f, turn) => {
      // the plate lies wholly inside its own cell, just in from the edge, so two neighbours' plates never share a seam
      const m = sprite('mirror'), r = CELL / 2 - MIRROR_H / 2 - MIRROR_GAP;
      m.width = MIRROR_W; m.height = MIRROR_H;
      m.rotation = turn * Math.PI / 2;
      m.position.set([0, r, 0, -r][turn], [-r, 0, r, 0][turn]);
      return m;
    });
    c.addChild(body, face, ...mirrors);
    shadow.visible = c.visible = false;
    shadows.addChild(shadow); blocks.addChild(c);
    cellsView.push({ c, body, shadow, mirrors, cx, cy });
  }

  function syncBoard(cells, stage) {
    const tint = STAGE_TINT[Math.min(stage, STAGE_TINT.length - 1)];
    for (let i = 0; i < cellsView.length; i++) {
      const v = cellsView[i], on = (cells[i] & BLOCK) !== 0;
      v.c.visible = v.shadow.visible = on;
      if (!on) continue;
      v.c.alpha = v.shadow.alpha = 1; v.c.scale.set(1); v.c.position.set(v.cx, v.cy);
      v.body.tint = tint;
      for (let k = 0; k < 4; k++) v.mirrors[k].visible = hasMirror(cells[i], FACES[k]) === 1;
    }
  }
  const hideCell = i => { cellsView[i].c.visible = cellsView[i].shadow.visible = false; };
  /** True when a block sits in the last two rows (spec §11: the warning). */
  const inDanger = cells => { for (let i = (ROWS - 2) * COLS; i < cells.length; i++) if (cells[i] & BLOCK) return true; return false; };
  /** The views of the blocks in the last two rows (the ones the warning is about). */
  const dangerCells = cells => { const out = []; for (let i = (ROWS - 2) * COLS; i < cells.length; i++) if (cells[i] & BLOCK) out.push(cellsView[i]); return out; };

  // ---------- preview beads ----------
  const beads = [];
  function setPreview(pts) {
    let n = 0;
    if (pts) {
      const { step, alpha, alphaAfter } = FEEL.preview;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y);
        for (let d = step / 2; d < len; d += step) {
          let s = beads[n];
          if (!s) { s = beads[n] = sprite('dash'); s.tint = BEAM.preview; previewC.addChild(s); }
          s.visible = true; s.alpha = i === 1 ? alpha : alphaAfter;      // fainter after the first bounce
          s.position.set(a.x + (b.x - a.x) * d / len, a.y + (b.y - a.y) * d / len);
          n++;
        }
      }
    }
    for (let k = n; k < beads.length; k++) beads[k].visible = false;
  }

  // ---------- beam: a halo, a band and a core per straight segment, plus a round joint at each corner ----------
  const layers = [['beamHalo', 'halo'], ['beamGlow', 'band'], ['beamCore', 'core']].map(([name, key]) => {
    const c = new Container(); beamC.addChild(c);
    return { key, c, segs: Array.from({ length: SEGMENTS }, () => { const s = sprite(name, 0, 0.5); s.visible = false; c.addChild(s); return s; }) };
  });
  const joints = Array.from({ length: SEGMENTS }, () => { const s = sprite('dot'); s.visible = false; layers[1].c.addChild(s); return s; });
  let path = [];                                   // { x, y, len, start } per segment
  const beam = {
    total: 0,
    layout(pts) {
      path = []; let start = 0;
      for (let i = 1; i < pts.length && i <= SEGMENTS; i++) {
        const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y);
        path.push({ x: a.x, y: a.y, len, start, rot: Math.atan2(b.y - a.y, b.x - a.x) }); start += len;
      }
      beam.total = start;
      beam.setTint(false); beamC.alpha = 1; beamC.visible = true;
      layers[0].c.visible = FEEL.enabled; layers[0].c.alpha = FEEL.beam.haloAlpha;
      beam.setProgress(0);
    },
    /** Shows the path up to `d` world px from the emitter. */
    setProgress(d) {
      for (let i = 0; i < SEGMENTS; i++) {
        const p = path[i], w = p ? Math.min(Math.max(d - p.start, 0), p.len) : 0;
        for (const L of layers) {
          const s = L.segs[i]; s.visible = w > 0;
          if (w > 0) { s.position.set(p.x, p.y); s.rotation = p.rot; s.width = w; s.height = FEEL.beam[L.key]; }
        }
        const j = joints[i]; j.visible = i > 0 && w > 0;
        if (j.visible) { j.position.set(p.x, p.y); j.width = j.height = FEEL.beam.joint; }
      }
    },
    setTint(whiff) {
      layers[0].segs.forEach(s => { s.tint = whiff ? BEAM.whiff : BEAM.halo; });
      layers[1].segs.forEach(s => { s.tint = whiff ? BEAM.whiff : BEAM.glow; });
      joints.forEach(s => { s.tint = whiff ? BEAM.whiff : BEAM.glow; });
      layers[2].segs.forEach(s => { s.tint = BEAM.core; });
    },
    hide() { beamC.visible = false; },
    get view() { return beamC; },
  };
  beam.hide();

  // ---------- emitter ----------
  const pool = sprite('glow'); pool.tint = BEAM.spark; pool.alpha = 0.55; pool.width = pool.height = 150;
  const emitter = sprite('emitter');
  emitterC.position.set(EMIT_X, EMIT_Y); emitterC.addChild(pool, emitter);

  /** Fits the 720 × 1280 world into the canvas, centred; returns the placement so the DOM HUD can match it. */
  function fit(w, h) {
    const scale = Math.min(w / WORLD_W, h / WORLD_H), x = Math.round((w - WORLD_W * scale) / 2), y = Math.round((h - WORLD_H * scale) / 2);
    root.scale.set(scale); root.position.set(x, y);
    return { scale, x, y };
  }

  return { root, tex, board, line, fxC, emitter, cells: cellsView, syncBoard, hideCell, inDanger, dangerCells, setPreview, beam, fit, sprite };
}
