// Every juice tunable of BladeOath lives here. Effects read FEEL at call time, so editing window.FEEL in dev takes effect
// live. Durations in seconds, distances in CSS / logical px. Judgement numbers (windows, damage) live in the sim, not here.
export const FEEL = {
  enabled: true,                       // false = LOW effects / prefers-reduced-motion
  shake: {
    light: { px: 3, dur: 0.10 },       // landing a hit
    crit: { px: 7, dur: 0.22 },        // parry, interrupt, getting hit
    boss: { px: 12, dur: 0.38 },       // execution, boss phase, being broken
    step: 0.032,
    rotPerPx: 0.04,
  },
  // Hit-stop lives in the sim (HITSTOP_* ticks, whole world holds); the render only jolts the struck body meanwhile.
  jolt: { px: 2, heavyPx: 3.5 },
  spark: { light: 10, heavy: 22, guardBreak: 30 },   // particles per hit
  flash: { alpha: 0.45, dur: 0.1 },
  hurt: { dur: 0.55, ease: 'power2.out' },
  popup: { rise: 34, dur: 0.7, ease: 'power3.out' },
  ghost: { alpha: 0.55, dur: 0.28 },   // perfect-dodge afterimage
  cancelHint: true,                    // flash the player when a recovery can be cut by a dodge (assist; can be turned off)
  particles: { burst: 18, speed: 260, life: 0.38, gravity: 500, max: 384 },
  telegraph: { alpha: 0.22, pulse: 0.35, outline: 0.8, dash: 3 },   // wind-up range box (sim's hit box: telegraph = judgement); outline alpha floor; gold dash px
  camera: { lerp: 0.25, kick: 3 },  // render-only follow smoothing; kick = px nudge toward a hit
  rig: { flash: 0.07, trail: 7 },     // hit flash seconds on the skeleton; blade-trail length in frames
  camBias: { x: 48, y: 24 },          // touch layout: player framed left/up of centre so the button pad covers less (logical px)
  padIdle: 0.45,                       // touch layout: button opacity while no button is pressed
  ui: { in: 0.2, out: 0.14, inEase: 'back.out(1.7)', outEase: 'power2.in', stagger: 0.03 },
  // Player marker: a jade ring on the ground under the feet (stays on the ground while airborne = landing spot) with a
  // notch on the facing side. Jade is kept for the player only (white / gold / red belong to the foes' wind-up glows).
  marker: { on: true, rx: 13, ry: 5, width: 1.5, fill: 0.16, notch: 4 },
  // v8 strike FX (fx/strike.js, render/cel.js): slash crescents, dust, parry ring, hit flash, afterimages, pose motion.
  slash: { life: 0.16, width: 7, stopRate: 0.35 },   // seconds; band px at its thickest; speed while the hit-stop holds
  dust: { r: 4, speed: 22, life: 0.45, alpha: 0.32, hit: 3, heavy: 6, dodge: 4 },
  parryFx: { life: 0.32, lineLife: 0.18, r0: 6, r1: 34, width: 3, streak: 10 },
  hitFlash: 0.07,                                  // seconds a struck foe shows its white silhouette (atlas "!w" frames)
  after: { every: 2, alpha: 0.45, dur: 0.18 },     // afterimage: one copy every N frames while dashing / snapping / lunging
  pose: {                                          // code-driven motion between the two drawn poses of a move
    windSquash: 0.07, windBack: 2, windLean: 0.06, // wind-up: squash, step back (px), lean back (rad), all at full charge
    strikeStretch: 0.2, strikeFwd: 4, strikeLean: 0.08, strikeTicks: 2,   // first active ticks: stretch along the swing
    dashLean: 0.12, ease: 0.45,                    // lean while gliding; per-frame approach to the target (1 = instant)
  },
  colors: { player: 0x3fd6a0, slash: 0x7fe6c4, slashCore: 0xd8fff0, dust: 0x9a948a, white: 0xf3efe4, gold: 0xe3b34a, red: 0xe0503c, parry: 0xfff3c4, hurt: 0xc8423a, qi: 0x4f8fd8 },
};

if (import.meta.env?.DEV) window.FEEL = FEEL;
