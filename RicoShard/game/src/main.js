// 折光 boot: Pixi scene + turn-based match + render-only juice.
// The sim has no ticks: one shot is one choose(aim). Aiming takes as long as the player likes and never reaches the
// sim; the animation after a shot only replays that shot's events. The match is recorded by core/Recorder and
// re-verified on the device at the end (the same check a server would run).
import { Application } from 'pixi.js';
import { gsap } from 'gsap';
import { Recorder, verify, hash32 } from './sim/core/index.js';
import { AIM_COUNT, AIM_DX, AIM_DY, BLOCK, COLS, EMIT_X, EMIT_Y, GAME, ONE, ROWS, STAGE_SHOTS, previewPath, scoreBreakdown } from './sim/sim.js';
import { BG, LINE } from './assets/palette.js';
import { FEEL } from './fx/feel.js';
import { FxPool } from './fx/pool.js';
import { playShot } from './fx/shot.js';
import { createView } from './render/view.js';
import { createHud } from './ui/hud.js';
import { Sfx } from './audio/sfx.js';

// --- GSAP global settings (references/gsap.md §1) ---
gsap.defaults({ duration: 0.25, ease: 'power2.out', overwrite: 'auto' });
gsap.config({ force3D: true, nullTargetWarn: import.meta.env.DEV });
gsap.ticker.lagSmoothing(500, 33);

// --- Saved on this device only (gdd/10: offline, no server) ---
const STORE_KEY = `refract.save.sim${GAME.version}`;      // best scores of one rule version are not comparable with another's
const store = (() => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { return {}; } })();
store.best ??= {}; store.puzzle ??= 1; store.low ??= false;
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* storage may be blocked */ } };

// Reduced effects: the system setting or the in-game switch (spec §11 LOW column). Effects only read FEEL.enabled.
let reducedMotion = false;
const applyLow = () => { FEEL.enabled = !(store.low || reducedMotion); };
gsap.matchMedia().add('(prefers-reduced-motion: reduce)', () => { reducedMotion = true; applyLow(); return () => { reducedMotion = false; applyLow(); }; });
applyLow();

// Puzzle n is always the same board for everyone: the seed depends on nothing but n. ?seed=<n> plays a given seed.
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const seedOf = puzzle => (urlSeed > 0 ? urlSeed >>> 0 : hash32(2026, 77, puzzle));
const bestKey = () => (urlSeed > 0 ? `s${urlSeed}` : String(store.puzzle));

// --- Pixi ---
const stage = document.getElementById('stage'), shakeEl = document.getElementById('stage-shake'), ui = document.getElementById('ui');
const app = new Application();
await app.init({
  preference: 'webgl', resizeTo: stage, backgroundColor: BG.below,
  antialias: false, autoDensity: true, resolution: Math.min(devicePixelRatio, 2),
});
shakeEl.appendChild(app.canvas);
const view = createView(), fx = new FxPool(view);
app.stage.addChild(view.root);
let fit = { scale: 1, x: 0, y: 0 };
function layout() {
  fit = view.fit(app.screen.width, app.screen.height);
  ui.style.transform = `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})`;
}
app.renderer.on('resize', layout);
layout();

// --- Sound (knowledge-base/14): synthesised, 0 bytes; starts on the first gesture ---
const sfx = new Sfx();

// --- Interface ---
const hud = createHud(ui, {
  nudge(dir) { sfx.unlock(); if (mode === 'aim') { setAim(aim + dir); sfx.play('nudge'); } },
  start() { sfx.unlock(); sfx.play('click'); hud.hidePanel(); mode = 'aim'; setAim(aim); },
  again() { sfx.play('click'); newMatch(); hud.hidePanel(); mode = 'aim'; setAim(aim); },
  next() { sfx.play('click'); if (!(urlSeed > 0)) { store.puzzle++; save(); } newMatch(); hud.showStart({ puzzle: store.puzzle, best: store.best[bestKey()] }); },
  mute() { sfx.unlock(); sfx.setMuted(!sfx.muted); options(); },
  low() { store.low = !store.low; save(); applyLow(); options(); },
});
const options = () => hud.setOptions({ muted: sfx.muted, low: !FEEL.enabled });
options();

// --- Match ---
let rec, mode = 'start';          // 'start' | 'aim' | 'anim' | 'over'
let aim = (AIM_COUNT - 1) / 2, shot = null, dangerOn = false, dangerTweens = [], alarmed = [];

/** Empty rows between the lowest block and the bottom row: how many more descents the board can take. null = empty board. */
function rowsLeft(cells) {
  for (let i = cells.length - 1; i >= 0; i--) if (cells[i] & BLOCK) return ROWS - 1 - ((i / COLS) | 0);
  return null;
}

/** The warning (spec §11): the line turns orange and thicker, the blocks in the last two rows pulse, the HUD counts rows.
 *  Called after every board change, so the pulsing blocks are always the ones now in danger. */
function setDanger(on) {
  hud.setRows(rowsLeft(rec.sim.cells));
  for (const t of dangerTweens) t.kill();
  dangerTweens = [];
  for (const v of alarmed) v.c.scale.set(1);
  alarmed = [];
  view.line.alpha = 1; view.line.tint = on ? LINE.danger : LINE.calm; view.line.height = on ? FEEL.danger.lineH : FEEL.danger.lineCalmH;
  if (on && !dangerOn && mode !== 'start') sfx.play('danger');
  dangerOn = on;
  if (!on || !FEEL.enabled) return;                    // reduced effects keep the colour, the thick line and the count
  const D = FEEL.danger, loop = { duration: D.pulse, ease: 'sine.inOut', yoyo: true, repeat: -1 };
  dangerTweens.push(gsap.to(view.line, { alpha: D.min, ...loop }));
  alarmed = view.dangerCells(rec.sim.cells);
  if (alarmed.length) dangerTweens.push(gsap.to(alarmed.map(v => v.c.scale), { x: D.blockScale, y: D.blockScale, ...loop }));
}

function newMatch() {
  shot?.tl.kill(); shot = null; fx.clear();
  rec = new Recorder(GAME, seedOf(store.puzzle));
  const sim = rec.sim;
  view.beam.hide(); view.board.y = 0; view.syncBoard(sim.cells, sim.stage);
  setDanger(view.inDanger(sim.cells));
  hud.setScore(0, false); hud.setStage(0); hud.setShotsLeft(STAGE_SHOTS);
  hud.setHint('拖曳瞄準，放手發射');
  aim = (AIM_COUNT - 1) / 2;
  view.setPreview(null);
}

/** Sets the aim index (clamped) and redraws the preview line from the same trace the sim uses (spec §5.4). */
function setAim(index) {
  aim = Math.min(Math.max(Math.round(index), 0), AIM_COUNT - 1);
  if (mode === 'aim') view.setPreview(previewPath(rec.sim, aim).map(p => ({ x: p.x / ONE, y: p.y / ONE })));
}

/** The aim index whose direction is closest to the line from the emitter to a world point. */
function aimToward(x, y) {
  const vx = x - EMIT_X, vy = y - EMIT_Y, len = Math.hypot(vx, vy) || 1;
  let best = aim, bestDot = -Infinity;
  for (let i = 0; i < AIM_COUNT; i++) {
    const d = (vx * AIM_DX[i] + vy * AIM_DY[i]) / len;
    if (d > bestDot) { bestDot = d; best = i; }
  }
  return best;
}

function fire() {
  if (mode !== 'aim') return;
  const sim = rec.sim, stageBefore = sim.stage, scoreBefore = sim.score, shotsBefore = sim.stageShots;
  if (!rec.choose(aim)) return;
  mode = 'anim';
  hud.setHint('');
  hud.setShotsLeft(STAGE_SHOTS - (sim.stage === stageBefore && !sim.ended ? sim.stageShots : Math.min(STAGE_SHOTS, shotsBefore + 1)));
  shot = playShot({
    view, fx, sfx, hud, shakeEl, sim, events: sim.events.slice(), stage: stageBefore, score: scoreBefore, setDanger,
    onDone() {
      shot = null;
      hud.setStage(sim.stage);
      if (rec.phase === 'over') finish(); else { hud.setShotsLeft(STAGE_SHOTS - sim.stageShots); mode = 'aim'; setAim(aim); }
    },
  });
}

function finish() {
  mode = 'over';
  setDanger(false);
  const sim = rec.sim, v = verify(GAME, rec.upload()), key = bestKey(), prev = store.best[key];
  const isBest = v.valid && (prev == null || sim.score > prev);
  if (isBest) { store.best[key] = sim.score; save(); }
  hud.showResult({ cleared: sim.ended === 1, score: sim.score, b: scoreBreakdown(sim), best: store.best[key] ?? sim.score, isBest, puzzle: store.puzzle, verified: v.valid });
}

// --- Input: drag anywhere above the lantern to aim, release to fire; tap the lantern to fire the current aim.
// Screen position is converted to world coordinates first, so the aim does not depend on the device's size.
const toWorld = e => { const r = app.canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - fit.x) / fit.scale, y: (e.clientY - r.top - fit.y) / fit.scale }; };
// A tap on the field only moves the aim line; it never fires. Firing takes a drag (release) or a tap on the lantern,
// so a tap meant to skip the animation that lands a moment late cannot waste a shot.
// A finger hides what it points at, so touch aims at a point FEEL.aim.touchLift above the finger; a mouse aims at the cursor.
const AIM_FLOOR = EMIT_Y - 24, LANTERN_R = 64;
const aimAt = (e, p) => aimToward(p.x, p.y - (e.pointerType === 'touch' ? FEEL.aim.touchLift : 0));
let drag = null;                  // { id, onLantern, valid, x0, y0, moved }
stage.addEventListener('pointerdown', e => {
  sfx.unlock();
  if (mode === 'anim') { shot?.skip(); return; }
  if (mode !== 'aim') return;
  const p = toWorld(e);
  drag = { id: e.pointerId, onLantern: Math.hypot(p.x - EMIT_X, p.y - EMIT_Y) <= LANTERN_R, valid: false, x0: p.x, y0: p.y, moved: false };
  stage.setPointerCapture?.(e.pointerId);
  if (!drag.onLantern && p.y < AIM_FLOOR) { drag.valid = true; setAim(aimAt(e, p)); }
});
stage.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id || drag.onLantern || mode !== 'aim') return;
  const p = toWorld(e);
  if (Math.hypot(p.x - drag.x0, p.y - drag.y0) >= FEEL.aim.tapSlop) drag.moved = true;
  drag.valid = p.y < AIM_FLOOR;                        // dragged down to the lantern's level: releasing there cancels
  if (drag.valid) setAim(aimAt(e, p));
  hud.setHint(drag.valid ? '' : '放開取消');
});
const release = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (mode !== 'aim') return;
  hud.setHint('');
  if (e.type === 'pointercancel') return;
  const p = toWorld(e);
  if (d.onLantern ? Math.hypot(p.x - EMIT_X, p.y - EMIT_Y) <= LANTERN_R : d.valid && d.moved) fire();
  else if (!d.onLantern && d.valid) hud.setHint('點太陽發射，或拖曳後放手');
};
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
addEventListener('keydown', e => {
  sfx.unlock();
  if (e.key === 'm' || e.key === 'M') { sfx.setMuted(!sfx.muted); options(); return; }
  if (mode === 'anim' && (e.key === ' ' || e.key === 'Enter')) { shot?.skip(); return; }
  if (mode !== 'aim') return;
  if (e.key === 'ArrowLeft') setAim(aim + (e.shiftKey ? 10 : 1));
  else if (e.key === 'ArrowRight') setAim(aim - (e.shiftKey ? 10 : 1));
  else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(); }
});

// --- Frame loop: effects only. The sim never advances here.
app.ticker.add(t => fx.update(Math.min(t.deltaMS, 100) / 1000));

if (import.meta.env.DEV) {
  const { drawCallCounter } = await import('./debug/drawCalls.js');
  const dc = drawCallCounter(app);
  setInterval(() => hud.setDc(`DC ${dc()}  FPS ${app.ticker.FPS.toFixed(0)}  fx ${fx.live.length}`), 250);
  window.__game = { app, view, fx, sfx, hud, get rec() { return rec; }, get mode() { return mode; }, get aim() { return aim; }, get shot() { return shot; }, setAim, fire };   // console inspection only
}

newMatch();
hud.showStart({ puzzle: store.puzzle, best: store.best[bestKey()] });
