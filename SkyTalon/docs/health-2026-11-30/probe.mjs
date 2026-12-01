// Read-only probe: per boss slot outcome (killed / left / died during), hits per chapter, death location, gear at chapter start.
// Usage: node probe.mjs <leg 1-6> [seeds=30]   Writes nothing.
const R = new URL('../../game/', import.meta.url).href;
const { hash32, TPS } = await import(R + 'src/sim/core/index.js');
const S = await import(R + 'src/sim/sim.js');
const { HUMANS } = await import(R + 'tools/humanBots.mjs');
const leg = Number(process.argv[2]), N = Number(process.argv[3]) || 30;
const mod = leg === 1 ? S : await import(R + `src/sim/leg${leg}.js`);
const G = leg === 1 ? S.GAME : mod[`GAME${leg}`];
const seeds = Array.from({ length: N }, (_, i) => hash32(2026, 9, i));
const out = {};
for (const name of Object.keys(HUMANS)) {
  const bot = HUMANS[name];
  const slot = Array.from({ length: 8 }, () => ({ reached: 0, kill: 0, leave: 0, died: 0, ticks: 0, killTicks: 0, hits: 0, bul: 0, bulN: 0 }));
  const ch = Array.from({ length: 4 }, () => ({ reached: 0, waveHits: 0, bossHits: 0, diedWave: 0, diedBoss: 0, gear: 0 }));
  for (const seed of seeds) {
    const sim = G.createSim(seed);
    let cur = -1, start = 0, lastCh = -1;
    while (G.phase(sim) !== 'over') {
      if (G.phase(sim) === 'choice') { G.choose(sim, bot.pick(sim)); continue; }
      if (sim.chapter !== lastCh) { lastCh = sim.chapter; ch[lastCh].reached++; ch[lastCh].gear += sim.gear.reduce((a, b) => a + b, 0); }
      const before = sim.bossState ? sim.slot : -1;
      if (before >= 0 && cur !== before) { cur = before; start = sim.tick; slot[cur].reached++; }
      G.step(sim, bot.input(sim));
      if (cur >= 0) { slot[cur].bul += sim.bullets.length; slot[cur].bulN++; }
      for (const ev of sim.events) {
        if (ev.type === 'hurt' || ev.type === 'block') { if (cur >= 0) { slot[cur].hits++; ch[sim.chapter].bossHits++; } else ch[sim.chapter].waveHits++; }
        if (ev.type === 'bossDown') { slot[ev.boss].kill++; slot[ev.boss].killTicks += sim.tick - start; slot[ev.boss].ticks += sim.tick - start; cur = -1; }
        if (ev.type === 'bossLeave') { slot[ev.boss].leave++; slot[ev.boss].ticks += sim.tick - start; cur = -1; }
      }
    }
    if (sim.shields <= 0) { if (cur >= 0) { slot[cur].died++; slot[cur].ticks += sim.tick - start; ch[sim.chapter].diedBoss++; } else ch[sim.chapter].diedWave++; }
  }
  out[name] = { slot, ch };
}
const p = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
console.log(`## leg ${leg} v${G.version} (${N} seeds)`);
for (const [name, { slot, ch }] of Object.entries(out)) {
  console.log(`### ${name}`);
  console.log('| slot | reached | kill | leave | died | kill/reached | avg fight s | avg kill s | hits/fight | avg bullets |');
  slot.forEach((s, i) => console.log(`| ${i >> 1 ? '' : ''}${'C' + ((i >> 1) + 1) + (i % 2 ? ' boss' : ' mid')} | ${s.reached} | ${s.kill} | ${s.leave} | ${s.died} | ${p(s.kill, s.reached)} | ${(s.ticks / Math.max(1, s.reached) / TPS).toFixed(1)} | ${(s.killTicks / Math.max(1, s.kill) / TPS).toFixed(1)} | ${(s.hits / Math.max(1, s.reached)).toFixed(2)} | ${(s.bul / Math.max(1, s.bulN)).toFixed(0)} |`));
  console.log('| chapter | reached | gear lv at start | wave hits/run | boss hits/run | died in waves | died in boss |');
  ch.forEach((c, i) => console.log(`| C${i + 1} | ${c.reached} | ${(c.gear / Math.max(1, c.reached)).toFixed(1)} | ${(c.waveHits / Math.max(1, c.reached)).toFixed(2)} | ${(c.bossHits / Math.max(1, c.reached)).toFixed(2)} | ${c.diedWave} | ${c.diedBoss} |`));
}
