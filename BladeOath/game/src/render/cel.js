// Cel-shaded pose sprites (gdd/02 v5 art): one atlas of 12 whole-body poses per kind (art/tools/cel_build.py),
// including a four-frame walk cycle; the player also has a wind-up and a strike frame for every attack (v7).
// Render only. The pose is picked from the sim state every frame; facing left mirrors the sprite. The wind-up glow,
// telegraphs and blade trails stay procedural (world.js), so what you see is still timed by the sim.
// Returns null when the atlas fails to load; world.js then keeps the procedural bone rigs (render/rig.js).
import { Assets, Container, Sprite, Spritesheet } from 'pixi.js';
import celPng from '../assets/cel/actors.png';
import celData from '../assets/cel/actors.json';
import { S, MOVE_SKILL, MOVE_BRANCH, playerMove, foeMove } from '../sim/sim.js';
import { FEEL } from '../fx/feel.js';

export const CEL_KINDS = ['soldier', 'bug', 'caster', 'brute', 'mother', 'general', 'fallen'];   // index = sim foe type
const POSES = ['idle', 'walk1', 'walk2', 'walk3', 'walk4', 'windup', 'strike', 'guard', 'dodge', 'hurt', 'jump', 'down'];
// Player attack frames (v7, art/raw/cel_player_atk*_t1.png): [wind-up, strike] per basic move id, then per skill.
const ATTACK = ['c1w', 'c1s', 'c2w', 'c2s', 'c3w', 'c3s', 'spin', 'air1', 'dash', 'retreat', 'qi', 'dashw', 'air2w', 'air2',
  'ctrw', 'ctr', 'liftw', 'lift', 'smashw', 'smash', 'dive'];
const BASIC_FRAMES = [['c1w', 'c1s'], ['c2w', 'c2s'], ['c3w', 'c3s'], ['dashw', 'dash'], ['jump', 'air1'], ['air2w', 'air2'],
  ['c2w', 'spin'], ['ctrw', 'ctr'], ['liftw', 'lift'], ['smashw', 'smash'], ['c3w', 'c3s'], ['c1w', 'retreat'], ['dive', 'dive']];
const SKILL_FRAMES = [['dashw', 'dash'], ['c3w', 'c3s'], ['c1w', 'retreat'], ['c3w', 'c3s'], ['guard', 'guard'], ['c3w', 'qi']];
const MOVE_FLURRY = MOVE_BRANCH + 2; // 連環刺 (BRANCH[2]) alternates two thrusts while active
const WALK_STEP = 7;                 // world px walked per walk frame (four frames = one stride)
const HEIGHT = { player: 40, soldier: 40, bug: 15, caster: 40, brute: 56, mother: 56, general: 64, fallen: 66 };   // idle, world px

export async function loadCel() {
  try {
    const tex = await Assets.load(celPng);
    const sheet = new Spritesheet(tex, celData);   // meta.scale 2: textures are twice the world size (sharp when scaled up)
    await sheet.parse();
    const kind = (k, extra = []) => ({ height: HEIGHT[k], ...Object.fromEntries([...POSES, ...extra].map(p => [p, sheet.textures[`${k}/${p}`]])),
      white: Object.fromEntries(POSES.map(p => [p, sheet.textures[`${k}/${p}!w`]]).filter(([, t]) => t)) });   // v8 hit flash (art/tools/cel_flash.py)
    return { player: kind('player', ATTACK), foes: CEL_KINDS.map(k => kind(k)) };
  } catch (e) {
    console.warn('cel atlas failed, using bone rigs', e);
    return null;
  }
}

/** Which pose shows actor `e` this frame (walk = 0..3, the walk-cycle frame). */
export function celPose(e, isPlayer, walk) {
  const m = e.mv >= 0 ? (isPlayer ? playerMove(e.mv) : foeMove(e)) : null;
  const own = isPlayer && e.mv >= 0 ? (e.mv >= MOVE_SKILL ? SKILL_FRAMES[e.mv - MOVE_SKILL] : BASIC_FRAMES[e.mv]) : null;
  const [wind, strike] = own || [m?.stance ? 'guard' : 'windup', m?.stance ? 'guard' : 'strike'];
  switch (e.st) {
    case S.WINDUP: return wind;
    case S.ACTIVE: return isPlayer && e.mv === MOVE_FLURRY && Math.floor(e.stT / 3) % 2 ? 'dash' : strike;
    case S.RECOVER: return m && e.stT < (m.r >> 1) ? strike : e.z > 0 ? 'jump' : 'idle';
    case S.BLOCK: return 'guard';
    case S.DODGE: return 'dodge';
    case S.LAND: return 'dodge';
    case S.GRAB: return 'guard';
    case S.HITSTUN: case S.BROKEN: case S.HELD: return 'hurt';
    case S.CONTROL: return e.z > 0 ? 'hurt' : 'down';
    case S.DOWN: case S.DEAD: return 'down';
    case S.JUMP: return 'jump';
    case S.MOVE: return `walk${walk + 1}`;
    default: return 'idle';
  }
}

/** Drop-in for render/rig.js's Rig (same fields world.js reads: c, glow, tip, scale, flash, update). */
export class CelActor {
  constructor(tex, frames, isPlayer) {
    this.frames = frames; this.isPlayer = isPlayer;
    this.c = new Container();
    this.scale = frames.height / 38;                // world.js places glyphs and bars in units of the old 24 px rig
    this.shadow = new Sprite(tex.dot); this.shadow.anchor.set(0.5); this.shadow.tint = 0x000000; this.shadow.alpha = 0.3;
    this.glow = new Sprite(tex.ring); this.glow.anchor.set(0.5); this.glow.alpha = 0;
    this.sp = new Sprite(frames.idle);
    this.wf = new Sprite(frames.idle); this.wf.visible = false;   // white silhouette over the pose while flashing (foes)
    this.c.addChild(this.shadow, this.glow, this.sp, this.wf);
    this.tip = { x: 0, y: 0 };
    this.flash = 0; this.step = 0; this.lastX = 0;
    this.m = { sx: 1, sy: 1, rot: 0, ox: 0 };        // current code-driven pose motion (eased toward the target)
  }

  /**
   * Motion between the two drawn poses of a move (render only, from the sim's move timeline): the wind-up squashes,
   * steps back and leans back as it charges; the first active ticks stretch along the swing and lean in; a glide (dash,
   * snap) leans forward; everything eases back to rest over a few frames instead of snapping.
   */
  motion(e, d, glide) {
    const P = FEEL.pose, m = e.mv >= 0 ? (this.isPlayer ? playerMove(e.mv) : foeMove(e)) : null;
    let sx = 1, sy = 1, rot = 0, ox = 0, snap = false;
    if (FEEL.enabled && m && !m.stance) {
      if (e.st === S.WINDUP) {
        const k = Math.min(1, (e.stT + 1) / Math.max(1, m.w)), q = this.isPlayer ? 1 : 0.6;
        sx = 1 + P.windSquash * k * q; sy = 1 - P.windSquash * k * q; ox = -d * P.windBack * k * q; rot = -d * P.windLean * k * q;
        if (glide) rot = d * P.dashLean;
      } else if (e.st === S.ACTIVE && e.stT < P.strikeTicks) {
        const q = this.isPlayer ? 1 : 0.5;
        sx = 1 + P.strikeStretch * q; sy = 1 - P.strikeStretch * 0.5 * q; ox = d * P.strikeFwd * q; rot = d * P.strikeLean * q; snap = true;
      } else if (e.st === S.ACTIVE) { sx = 1 + P.strikeStretch * 0.3; sy = 1 - P.strikeStretch * 0.15; rot = d * P.strikeLean * 0.4; }
    }
    if (FEEL.enabled && e.st === S.DODGE) { rot = d * P.dashLean * (this.isPlayer ? 1 : 0); sy = 0.96; sx = 1.04; }
    const t = this.m, a = snap || !FEEL.enabled ? 1 : P.ease;
    t.sx += (sx - t.sx) * a; t.sy += (sy - t.sy) * a; t.rot += (rot - t.rot) * a; t.ox += (ox - t.ox) * a;
    return t;
  }

  update(e, x, y, lift, _pose, dt) {
    const moved = Math.abs(x - this.lastX);
    this.lastX = x;
    const dy = Math.abs(y - (this.lastY ?? y)); this.lastY = y;
    if ((moved > 0.05 || dy > 0.05) && moved < 8) this.step += moved + dy; else if (e.st !== S.MOVE && e.st !== S.READY) this.step = 0;
    this.c.position.set(Math.round(x), Math.round(y));
    // foes walk while READY too (they have no MOVE state): show the cycle whenever they are actually moving
    const walking = !this.isPlayer && e.st === S.READY && (moved > 0.05 || dy > 0.05);
    const pose = walking ? `walk${Math.floor(this.step / WALK_STEP) % 4 + 1}` : celPose(e, this.isPlayer, Math.floor(this.step / WALK_STEP) % 4);
    const t = this.frames[pose];
    if (this.sp.texture !== t) { this.sp.texture = t; this.sp.anchor.copyFrom(t.defaultAnchor); }
    const d = e.face === 128 ? -1 : 1;
    const mo = this.motion(e, d, this.isPlayer && e.st === S.WINDUP && e.snap > 0);
    this.sp.scale.set(d * mo.sx, mo.sy);
    this.sp.rotation = mo.rot; this.sp.x = mo.ox;
    this.sp.y = -lift;
    const H = this.frames.height;
    this.shadow.scale.set(H / 40 * (pose === 'down' ? 2.2 : 1.3), H / 40 * 0.45);
    this.shadow.alpha = 0.3 * Math.max(0.3, 1 - lift / 60);
    this.tip.x = x + d * t.width * 0.42; this.tip.y = y - lift - H * (e.st === S.ACTIVE ? 0.55 : 0.6);
    if (this.flash > 0) this.flash -= dt;
    const w = this.flash > 0 ? this.frames.white?.[pose] : null;
    this.wf.visible = !!w;
    if (w) {                                         // foes: a white silhouette from the atlas (half-res, drawn at 2x)
      if (this.wf.texture !== w) { this.wf.texture = w; this.wf.anchor.copyFrom(w.defaultAnchor); }
      this.wf.scale.set(2 * d * mo.sx, 2 * mo.sy); this.wf.rotation = mo.rot; this.wf.position.set(mo.ox, -lift);
    }
    this.sp.alpha = this.flash > 0 && !w ? 0.45 : 1; // the player has no silhouette frames: blink instead (no filter either way)
  }
}
