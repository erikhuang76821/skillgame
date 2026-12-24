// Strike FX (v8, gdd/02 玩家特效色): the player's crescent slash arcs, dust puffs, the parry ring and screen line.
// One Graphics redrawn every frame from a short list of live effects (render only, driven by sim events). No filter, no
// blend mode: it batches with the sprites, so the draw-call count does not change. The player's own effects are jade /
// pale jade, never the foes' white / gold / red wind-up colours; dust is grey; the parry keeps its parry colour.
import { Graphics } from 'pixi.js';
import { FEEL } from './feel.js';

// Slash shapes per move name: from / to angle (radians, 0 = facing, negative = up), radius scale, thickness scale.
// 'thrust' = a long straight streak, 'spin' = a full ring around the body.
const SHAPE = {
  一段: { a0: -1.2, a1: 0.9 }, 二段: { a0: 0.9, a1: -1.2 }, 三段: { kind: 'thrust', k: 1.2 },
  衝刺突: { kind: 'thrust', k: 1.3 }, 連環刺: { kind: 'thrust', k: 0.9 }, 疾刺: { kind: 'thrust', k: 1.3 },
  迴旋斬: { kind: 'spin' }, 回身斬: { a0: -1.0, a1: 1.0, k: 1.1 }, 反擊: { a0: -1.4, a1: 1.0, k: 1.3, w: 1.4 },
  挑雲: { a0: 1.0, a1: -1.6, k: 1.2, w: 1.2 }, 破岳: { a0: -1.6, a1: 1.1, k: 1.3, w: 1.5 },
  跳斬: { a0: -1.0, a1: 1.2 }, '跳斬・二': { a0: -1.3, a1: 1.4, k: 1.15, w: 1.2 }, 回風: { a0: -1.0, a1: 1.0 },
};

export class StrikeFx {
  constructor() {
    this.g = new Graphics();
    this.live = [];
  }

  /** A crescent in front of the swinger: (x, y) chest, d = +1 right / −1 left, len = the move's reach (px). */
  slash(x, y, d, name, len) {
    if (!FEEL.enabled) return;
    const s = SHAPE[name] ?? { a0: -1.1, a1: 0.9 };
    this.live.push({ type: s.kind ?? 'arc', x, y, d, a0: s.a0, a1: s.a1, r: Math.max(18, len) * 0.85 * (s.k ?? 1), w: FEEL.slash.width * (s.w ?? 1), t: 0, life: FEEL.slash.life });
  }

  /** Grey puffs at a body's feet, drifting along `dir` (+1 / −1 / 0). */
  dust(x, y, dir, n) {
    if (!FEEL.enabled) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      this.live.push({ type: 'dust', x: x + (u - 0.5) * 10, y: y - u * 2, vx: (dir || (u < 0.5 ? -1 : 1)) * FEEL.dust.speed * (0.4 + u * 0.6), vy: -6 - u * 8,
        r: FEEL.dust.r * (0.7 + 0.6 * ((i * 7) % 5) / 4), t: 0, life: FEEL.dust.life * (0.7 + 0.3 * u) });
    }
  }

  /** Parry: an expanding ring at the guard, a thin line across the whole view at that height, short radial streaks. */
  parry(x, y, viewL, viewR) {
    this.live.push({ type: 'ring', x, y, t: 0, life: FEEL.parryFx.life });
    if (FEEL.enabled) this.live.push({ type: 'line', x, y, l: viewL, rr: viewR, t: 0, life: FEEL.parryFx.lineLife });
  }

  /** @param {number} dt seconds; `held` = the sim is in hit-stop (effects creep on at FEEL.slash.stopRate) */
  update(dt, held) {
    const g = this.g; g.clear();
    const step = held ? dt * FEEL.slash.stopRate : dt;
    const C = FEEL.colors, P = FEEL.parryFx;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const e = this.live[i];
      e.t += e.type === 'dust' ? dt : step;
      if (e.t >= e.life) { this.live.splice(i, 1); continue; }
      const k = e.t / e.life;
      if (e.type === 'arc') this.arc(g, e, k);
      else if (e.type === 'thrust') {
        const grow = Math.min(1, k / 0.3), a = 1 - Math.max(0, (k - 0.3) / 0.7), L = e.r * 1.3 * grow, h = e.w * 0.8 * (1 - k * 0.6);
        const x0 = e.x + e.d * 4, x1 = x0 + e.d * L;
        g.poly([x0, e.y - h, x1, e.y - 0.5, x1 + e.d * 6, e.y, x1, e.y + 0.5, x0, e.y + h]).fill({ color: C.slash, alpha: 0.85 * a });
        g.moveTo(x0, e.y).lineTo(x1 + e.d * 4, e.y).stroke({ width: 1, color: C.slashCore, alpha: a });
      } else if (e.type === 'spin') {
        const a = 1 - k, r = e.r * (0.7 + 0.4 * k);
        g.ellipse(e.x, e.y + 6, r, r * 0.45).stroke({ width: e.w * (1 - k * 0.7), color: C.slash, alpha: 0.8 * a });
      } else if (e.type === 'dust') {
        const r = e.r * (0.6 + 0.9 * k);
        g.circle(e.x + e.vx * e.t, e.y + e.vy * e.t, r).fill({ color: C.dust, alpha: FEEL.dust.alpha * (1 - k) });
      } else if (e.type === 'ring') {
        const r = P.r0 + (P.r1 - P.r0) * (1 - (1 - k) * (1 - k));
        g.circle(e.x, e.y, r).stroke({ width: P.width * (1 - k * 0.6), color: C.parry, alpha: 1 - k });
        for (let j = 0; j < 8; j++) {
          const an = (j / 8) * Math.PI * 2 + 0.2, r0 = r * 0.6, r1 = r * 0.6 + P.streak * (1 - k);
          g.moveTo(e.x + Math.cos(an) * r0, e.y + Math.sin(an) * r0 * 0.7).lineTo(e.x + Math.cos(an) * r1, e.y + Math.sin(an) * r1 * 0.7);
        }
        g.stroke({ width: 1.5, color: C.parry, alpha: 1 - k });
      } else if (e.type === 'line') {
        g.rect(e.l, e.y - 0.5, e.rr - e.l, 1 + 2 * (1 - k)).fill({ color: C.parry, alpha: 0.7 * (1 - k) });
      }
    }
  }

  /** Crescent: the leading edge sweeps from a0 to a1 over the first 35 % of its life, then the whole band thins and fades. */
  arc(g, e, k) {
    const sweep = Math.min(1, k / 0.35), fade = 1 - Math.max(0, (k - 0.35) / 0.65);
    const n = 14, aEnd = e.a0 + (e.a1 - e.a0) * sweep, pts = [], inner = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, an = e.a0 + (aEnd - e.a0) * u;
      const th = e.w * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.35 + 0.65 * fade);   // thick in the middle, sharp tips
      const cx = Math.cos(an) * e.d, cy = Math.sin(an);
      pts.push(e.x + cx * e.r, e.y + cy * e.r * 0.8);
      inner.unshift(e.x + cx * (e.r - th), e.y + cy * (e.r - th) * 0.8);
    }
    g.poly([...pts, ...inner]).fill({ color: FEEL.colors.slash, alpha: 0.75 * fade });
    const last = pts.length - 2;
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i <= last; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke({ width: 1, color: FEEL.colors.slashCore, alpha: fade });
  }
}
