// Replays one shot's sim events as a GSAP timeline (spec §11; art/vfx/light-beam, crystal-break, stage-clear).
// The result is already final when this starts: `sim` is the state after choose(), `events` its event list, and the
// view still shows the board from before the shot. Skipping jumps the timeline to its end; every state change runs
// in order either way, only the sounds and sparks are left out.
import { gsap } from 'gsap';
import { BEAM, LINE, STAGE_TINT } from '../assets/palette.js';
import { BREAK_SCORE, CELL, COLS, EMIT_X, EMIT_Y, FIELD_TOP, ONE, ROWS, SHOT_BONUS, stageWeight } from '../sim/sim.js';
import { bouncePitch, breakPitch } from '../audio/sfx.js';
import { FEEL } from './feel.js';
import { shake } from './shake.js';
import { flash, hurt } from './overlay.js';

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * @param c { view, fx, sfx, hud, shakeEl, sim, events, stage (before the shot), score (before the shot), onDone }
 * @returns {{ tl: gsap.core.Timeline, skip: () => void }}
 */
export function playShot(c) {
  const { view, fx, sfx, hud, events, sim } = c, F = FEEL, low = !F.enabled;
  let skipping = false;
  const live = () => !skipping;                                  // sounds and sparks only when actually watched
  const tint = STAGE_TINT[Math.min(c.stage, STAGE_TINT.length - 1)];

  // ---------- the path and where along it each event happens ----------
  const pts = [{ x: EMIT_X, y: EMIT_Y }], marks = [];
  let dist = 0, bounces = 0, breaks = 0;
  for (const e of events) {
    if (e.type === 'bounce' || e.type === 'fizzle' || e.type === 'exit') {
      const p = e.type === 'exit' ? { x: e.x / ONE, y: EMIT_Y } : { x: e.x / ONE, y: e.y / ONE }, a = pts[pts.length - 1];
      dist += Math.hypot(p.x - a.x, p.y - a.y); pts.push(p);
      marks.push({ d: dist, e, p, n: e.type === 'bounce' ? ++bounces : 0 });
    } else if (e.type === 'break') marks.push({ seg: pts.length - 1, e, startD: dist });
  }
  for (const m of marks) {
    if (m.seg === undefined) continue;                           // a break: project the cell centre onto its segment
    const a = pts[m.seg], b = pts[m.seg + 1] ?? a, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    m.p = { x: m.e.col * CELL + CELL / 2, y: FIELD_TOP + m.e.row * CELL + CELL / 2 };
    m.d = m.startD + Math.min(Math.max(((m.p.x - a.x) * (b.x - a.x) + (m.p.y - a.y) * (b.y - a.y)) / len, 0), len);
    breaks++;
  }
  const speed = Math.max(F.beam.speed, dist / F.beam.maxDur), travel = low ? 0 : dist / speed;
  const at = d => (low ? 0 : d / speed);

  // ---------- one event ----------
  let shown = c.score;
  const addScore = n => { shown += n; hud.setScore(shown, live()); };
  function onBounce(m) {
    if (!live()) return;
    sfx.play('bounce', { pitch: bouncePitch(m.n), gain: m.e.wall ? 0.6 : 1 });
    if (low) return;
    const k = m.e.wall ? F.bounce.wallScale : 1, B = F.bounce;
    fx.spawn('glow', { ...m.p, tint: BEAM.spark, life: B.glowDur, size0: B.glow * k * 0.6, size1: B.glow * k, a0: 0.85 });
    fx.spawn('dot', { ...m.p, tint: BEAM.core, life: B.glowDur, size0: B.spark * k, size1: B.spark * k * 0.4, a0: 1 });
    fx.spawn('sparkle', { ...m.p, tint: BEAM.glint, life: B.sparkleDur, size0: B.sparkle * k * 0.4, size1: B.sparkle * k, a0: 1, spin: B.sparkleTurn });
    fx.spawn('sparkle', { ...m.p, tint: BEAM.glint, life: B.sparkleDur, size0: B.sparkle2 * k * 0.4, size1: B.sparkle2 * k, a0: 1, rot: Math.PI / 4, spin: -B.sparkleTurn });
  }
  function onBreak(m) {
    const i = m.e.row * COLS + m.e.col, v = view.cells[i], B = F.break;
    const pts = BREAK_SCORE * stageWeight(c.stage);
    addScore(pts);
    if (!live()) { view.hideCell(i); return; }
    sfx.play('break', { pitch: breakPitch(m.e.n) });
    hud.popup(m.p.x, m.p.y, `+${pts}`);
    if (low) {                                                   // reduced effects: the block just fades
      gsap.to([v.c, v.shadow], { alpha: 0, duration: B.lowFade, ease: 'none', onComplete: () => view.hideCell(i) });
      return;
    }
    view.hideCell(i);
    fx.spawn('glow', { ...m.p, life: B.flashLife, size0: B.flash, size1: B.flash * 1.2, a0: 0.8 });
    fx.spawn('ring', { ...m.p, tint, life: B.ringLife, size0: B.ringFrom, size1: B.ringTo, a0: 1 });
    for (let k = 0; k < B.shards; k++) {
      const a = rnd(0, Math.PI * 2), s = B.shardSpeed * rnd(0.45, 1);
      fx.spawn('shard', { x: m.p.x + Math.cos(a) * B.shardFrom, y: m.p.y + Math.sin(a) * B.shardFrom, tint, life: B.shardLife * rnd(0.7, 1),
        size0: rnd(B.shardSize[0], B.shardSize[1]), size1: B.shardEnd, a0: 1, a1: B.shardFade,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - B.shardLift, g: B.gravity, rot: a, spin: rnd(-B.spin, B.spin) });
    }
    if (m.e.n >= B.shakeFromNth) shake(c.shakeEl, m.e.n >= B.critFromNth ? 'crit' : 'light');
  }
  function onFizzle(m) {
    if (!live()) return;
    sfx.play('fizzle');
    if (!low) fx.spawn('glow', { ...m.p, tint: BEAM.whiff, life: F.fizzle.dur, size0: F.fizzle.glow, size1: F.fizzle.glow * 0.3, a0: 0.7 });
  }

  // ---------- the timeline ----------
  const tl = gsap.timeline({ onComplete: () => { hud.setScore(sim.score, false); c.onDone(); } });
  const state = { d: 0 };
  tl.call(() => {
    view.setPreview(null); view.beam.layout(pts);
    if (low) view.beam.setProgress(dist);
    if (!live()) return;
    sfx.play('fire');
    if (low) return;
    const f = F.fire;
    gsap.timeline().to(view.emitter.scale, { x: f.sx, y: f.sy, duration: f.in, ease: 'power4.out' }).to(view.emitter.scale, { x: 1, y: 1, duration: f.out, ease: f.outEase });
    fx.spawn('glow', { x: EMIT_X, y: EMIT_Y, tint: BEAM.spark, life: f.glowDur, size0: f.glow * 0.6, size1: f.glow, a0: 0.8 });
  }, null, 0);
  if (!low) tl.to(state, { d: dist, duration: travel, ease: 'none', onUpdate: () => view.beam.setProgress(state.d) }, 0);
  for (const m of marks) tl.call(m.e.type === 'bounce' ? onBounce : m.e.type === 'break' ? onBreak : m.e.type === 'fizzle' ? onFizzle : () => {}, [m], at(m.d));

  const end = low ? F.beam.lowDur : travel + F.beam.hold;
  if (breaks === 0) tl.call(() => {                              // a wasted shot must not pass unnoticed (kb/17 §4)
    view.beam.setTint(true);
    if (live()) { sfx.play('whiff'); hud.whiff(); }
  }, null, end);
  tl.to(view.beam.view, { alpha: 0, duration: breaks === 0 ? F.whiff.dur : F.beam.fade, ease: 'power1.in', onComplete: () => view.beam.hide() }, end);

  // ---------- what the shot led to ----------
  let t = end;
  const danger = () => c.setDanger(view.inDanger(sim.cells));
  for (const e of events) {
    if (e.type === 'descend') {
      tl.call(() => { view.syncBoard(sim.cells, sim.stage); view.board.y = -CELL; if (live()) sfx.play('descend'); }, null, t);
      tl.to(view.board, { y: 0, duration: low ? 0.01 : F.descend.dur, ease: F.descend.ease }, t);
      t += low ? 0.01 : F.descend.dur;
      tl.call(danger, null, t);
    } else if (e.type === 'stageClear') {
      tl.call(() => { c.setDanger(false); if (live()) { sfx.play('stageClear'); flash(); } }, null, t);
      t += F.stageClear.lead;
      for (let k = 0; k < e.saved; k++, t += F.stageClear.bonusStep) {
        tl.call(n => { const pts = SHOT_BONUS * stageWeight(e.stage); addScore(pts); if (live()) { sfx.play('bonus', { pitch: 1 + n * 0.04 }); hud.popup(EMIT_X, FIELD_TOP + 200 - n * 6, `+${pts}`); } }, [k], t);
      }
      const S = F.stageClear;
      tl.call(() => { if (live()) hud.stamp(e.stage + 1, e.saved, e.saved * SHOT_BONUS * stageWeight(e.stage), S); }, null, t);
      t += low ? 0.2 : S.stampIn + S.stampHold;
    } else if (e.type === 'stageStart') {
      const S = F.stageStart;
      tl.call(() => {
        view.syncBoard(sim.cells, sim.stage); hud.setStage(sim.stage); danger();
        if (!live()) return;
        sfx.play('stageStart');
        if (low) return;
        for (const v of view.cells) {                            // rows appear from the top down
          if (!v.c.visible) continue;
          const row = Math.round((v.cy - FIELD_TOP) / CELL), delay = row * COLS * S.stagger;
          gsap.from(v.c, { y: v.cy - S.rise, alpha: 0, duration: S.dur, ease: S.ease, delay });
          gsap.from(v.c.scale, { x: S.from, y: S.from, duration: S.dur, ease: S.ease, delay });
          gsap.from(v.shadow, { alpha: 0, duration: S.dur, delay });
        }
      }, null, t);
      t += low ? 0.05 : S.dur + ROWS * COLS * S.stagger * 0.5;
    } else if (e.type === 'over') {
      if (e.reason === 'crush') tl.call(() => {
        view.line.tint = LINE.lost;
        if (live()) { sfx.play('lose'); shake(c.shakeEl, 'boss'); hurt(0.8); }
      }, null, t);
      else tl.call(() => { if (live()) sfx.play('win'); }, null, t);
      t += F.over.delay;
    }
  }
  tl.call(() => {}, null, t);                                    // keeps the timeline open until the last step is over

  return {
    tl,
    skip() { if (tl.progress() >= 1) return; skipping = true; fx.clear(); gsap.killTweensOf(view.cells.flatMap(v => [v.c, v.c.scale, v.shadow])); tl.progress(1); view.syncBoard(sim.cells, sim.stage); view.board.y = 0; },
  };
}
