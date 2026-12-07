// The game frame on screen (UI only): the 480x270 view is letterboxed into the window exactly as render/world.js
// layout() does it (integer scale from 2x up). The HUD is placed inside this rectangle, not against the window edges,
// so bars, score and buttons sit on the picture on any aspect ratio. Published as CSS variables on <html>:
//   --fx --fy --fw --fh   frame left / top / width / height (px)
//   --ui                  HUD scale from the frame height (1 = a 720 px tall frame), clamped for readability
//   --pad-s               touch pad scale (kept large enough that the smallest button stays >= 44 px)
import { VIEW_W, VIEW_H } from '../sim/sim.js';

export function frameRect(W = innerWidth, H = innerHeight) {
  const s0 = Math.min(W / VIEW_W, H / VIEW_H), s = s0 >= 2 ? Math.floor(s0) : s0;
  const w = VIEW_W * s, h = VIEW_H * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

export function trackFrame(root = document.documentElement) {
  const apply = () => {
    const f = frameRect(), set = (k, v) => root.style.setProperty(k, v);
    set('--fx', `${f.x}px`); set('--fy', `${f.y}px`); set('--fw', `${f.w}px`); set('--fh', `${f.h}px`);
    set('--ui', String(Math.min(2.2, Math.max(0.8, f.h / 720))));
    set('--pad-s', String(Math.min(1.8, Math.max(0.82, f.h / 600))));   // 54 px skill buttons x 0.82 = 44 px
  };
  addEventListener('resize', apply);
  apply();
}
