// Short-lived effect sprites (shards, rings, glows, glints): one fixed pool in the view's effects layer, all from the
// atlas, so they add no draw call. Render layer only: Math.random here never reaches the sim.
import { FRAMES } from '../assets/atlas.js';
import { FEEL } from './feel.js';

export class FxPool {
  /** @param view the object from render/view.js */
  constructor(view) { this.view = view; this.live = []; this.free = []; }

  /**
   * @param frame atlas frame name
   * @param o { x, y, tint, life, size0, size1 (px), a0, a1 (alpha), vx, vy, g (px/s²), rot, spin (rad/s) }
   */
  spawn(frame, o) {
    if (this.live.length >= FEEL.fxMax) this.kill(0);                 // drop the oldest instead of growing
    const s = this.free.pop() ?? this.view.fxC.addChild(this.view.sprite(frame));
    s.texture = this.view.tex[frame]; s.visible = true; s.tint = o.tint ?? 0xffffff;
    s.position.set(o.x, o.y); s.rotation = o.rot ?? 0;
    const p = { s, t: 0, life: o.life, w: FRAMES[frame].w, size0: o.size0, size1: o.size1 ?? o.size0, a0: o.a0 ?? 1, a1: o.a1 ?? 0,
      vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, spin: o.spin ?? 0 };
    this.apply(p, 0);
    this.live.push(p);
  }

  apply(p, k) {                                                       // k = 0..1 through the life
    const e = 1 - (1 - k) * (1 - k);                                  // ease-out for size, linear for alpha
    p.s.scale.set((p.size0 + (p.size1 - p.size0) * e) / p.w);
    p.s.alpha = p.a0 + (p.a1 - p.a0) * k;
  }

  kill(i) { const p = this.live[i]; p.s.visible = false; this.free.push(p.s); this.live.splice(i, 1); }
  clear() { while (this.live.length) this.kill(this.live.length - 1); }

  /** @param {number} dt seconds of render time */
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.t += dt;
      if (p.t >= p.life) { this.kill(i); continue; }
      p.vy += p.g * dt;
      p.s.x += p.vx * dt; p.s.y += p.vy * dt; p.s.rotation += p.spin * dt;
      this.apply(p, p.t / p.life);
    }
  }
}
