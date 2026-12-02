// Every juice tunable of 折光 lives here (spec §11; art/vfx/*.json hold the ranges). Effects read FEEL at call time,
// so editing window.FEEL in dev takes effect live. Durations in seconds, distances in world px (720 × 1280).
// Nothing here reaches the sim: a shot's result is final when choose() returns, the effects only replay its events.
export const FEEL = {
  enabled: true,                       // false = "降低特效" or prefers-reduced-motion
  shake: {
    light: { px: 3, dur: 0.10 },       // 3rd and 4th block of one shot
    crit: { px: 6, dur: 0.18 },        // 5th block onwards
    boss: { px: 10, dur: 0.35 },       // the board reaches the bottom line
    step: 0.032, rotPerPx: 0.04,
  },
  flash: { alpha: 0.35, dur: 0.12 },   // stage clear
  hurt: { dur: 0.6, ease: 'power2.out' },

  // art/vfx/light-beam.json
  beam: {
    speed: 3600,                       // px/s of the head
    maxDur: 0.6,                       // the whole path never takes longer than this
    lowDur: 0.12,                      // reduced effects: the path appears at once and holds this long
    hold: 0.06, fade: 0.25,
    band: 18, core: 8, halo: 64, haloAlpha: 0.5,
    joint: 18,
  },
  fire: { sx: 1.3, sy: 0.72, in: 0.05, out: 0.28, outEase: 'elastic.out(1, 0.4)', glow: 190, glowDur: 0.25 },
  bounce: { glow: 110, glowDur: 0.22, spark: 20, sparkle: 54, sparkle2: 30, sparkleDur: 0.3, sparkleTurn: 0.6, wallScale: 0.7 },
  // art/vfx/crystal-break.json
  break: {
    shards: 9, shardSpeed: 320, shardLife: 0.5, gravity: 700, spin: 9, shardLift: 90, shardFrom: 18,
    shardSize: [20, 30], shardEnd: 12, shardFade: 0.25,
    ringFrom: 40, ringTo: 120, ringLife: 0.18,
    flash: 130, flashLife: 0.1,
    lowFade: 0.15,
    shakeFromNth: 3, critFromNth: 5,
    popRise: 46, popDur: 0.55,
  },
  fizzle: { glow: 70, dur: 0.3 },
  whiff: { dur: 0.3, hudShake: 6 },    // a shot that broke nothing: the beam greys out as it fades
  preview: { step: 30, alpha: 0.75, alphaAfter: 0.4, pulse: 0.9 },
  descend: { dur: 0.22, ease: 'power2.inOut' },
  danger: { pulse: 0.5, min: 0.55, lineCalmH: 6, lineH: 14, blockScale: 1.07 },   // line thickness calm / warning; blocks in the last two rows pulse
  aim: { tapSlop: 14, touchLift: 110 },   // a press that moves less than tapSlop only aims; touch aims this far above the finger
  // art/vfx/stage-clear.json
  stageClear: { lead: 0.15, bonusStep: 0.06, stampIn: 0.25, stampHold: 0.45, stampOut: 0.15 },
  stageStart: { rise: 30, from: 0.6, dur: 0.4, ease: 'back.out(1.2)', stagger: 0.012 },
  over: { delay: 0.35, lostFlash: 0.5 },
  ui: { in: 0.25, out: 0.15, inEase: 'back.out(1.7)', outEase: 'power2.in', stagger: 0.04, scorePop: 1.25 },
  fxMax: 260,                          // live effect sprites; the oldest is dropped past this
};

if (import.meta.env?.DEV) window.FEEL = FEEL;
