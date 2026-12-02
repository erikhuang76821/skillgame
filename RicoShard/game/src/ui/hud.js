// 折光's interface: plain HTML over the canvas (0 draw calls). #ui is a 720 × 1280 box that is scaled and placed
// exactly over the world, so everything here is laid out in world px. Never shaken (it sits outside #stage-shake).
// Reads results from the sim through main.js; holds no rules. Scoring numbers shown here come from the sim's constants.
import { gsap } from 'gsap';
import { FEEL } from '../fx/feel.js';
import { BREAK_SCORE, MAX_BOUNCES, SHOT_BONUS, STAGES, STAGE_COUNT, STAGE_ROWS, STAGE_SHOTS, stageWeight } from '../sim/sim.js';

/** The most a match can score (spec §6): every block broken and every stage cleared with its first shot. */
let MAX_SCORE = 0;
for (let k = 0; k < STAGES; k++) MAX_SCORE += (STAGE_ROWS[k] * STAGE_COUNT[k] * BREAK_SCORE + (STAGE_SHOTS - 1) * SHOT_BONUS) * stageWeight(k);

const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };

/** @param on { nudge(dir), start(), again(), next(), mute(), low() } */
export function createHud(ui, on) {
  ui.innerHTML = `
    <div class="top">
      <div class="box score"><span class="label">分數</span><b class="num">0</b></div>
      <div class="box stage"><span class="label">第 <b class="stage-n">1</b> 段</span><span class="pips">${'<i></i>'.repeat(STAGES)}</span></div>
      <div class="box shots">
        <span class="line"><span class="label">本段剩</span><b class="num">${STAGE_SHOTS}</b><span class="label">發</span></span>
        <span class="rows">離底線 <b>–</b> 列</span>
      </div>
    </div>
    <button class="opt mute" type="button"></button>
    <button class="opt low" type="button"></button>
    <div class="hint" role="status"></div>
    <button class="nudge left" type="button" aria-label="角度往左一格">◀</button>
    <button class="nudge right" type="button" aria-label="角度往右一格">▶</button>
    <div class="pops" aria-hidden="true"></div>
    <div class="stamp" aria-hidden="true"></div>
    <div class="panel" hidden></div>
    <div class="dc" hidden></div>`;
  const q = s => ui.querySelector(s);
  const scoreEl = q('.score .num'), shotsEl = q('.shots .num'), shotsBox = q('.shots'), stageN = q('.stage-n'), pips = [...ui.querySelectorAll('.pips i')];
  const rowsEl = q('.rows');
  const hint = q('.hint'), pops = q('.pops'), stampEl = q('.stamp'), panel = q('.panel'), muteBtn = q('.mute'), lowBtn = q('.low');

  // ◀ ▶: one step per press; holding repeats
  for (const [sel, dir] of [['.left', 1], ['.right', -1]]) {
    const b = q(sel); let timer = 0;
    const stop = () => { clearTimeout(timer); clearInterval(timer); timer = 0; };
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); on.nudge(dir);
      timer = setTimeout(() => { timer = setInterval(() => on.nudge(dir), 60); }, 320);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
  }
  muteBtn.addEventListener('click', () => on.mute());
  lowBtn.addEventListener('click', () => on.low());
  for (const b of [muteBtn, lowBtn]) b.addEventListener('pointerdown', e => e.stopPropagation());

  function show(html, bind) {
    panel.innerHTML = html; panel.hidden = false;
    bind(s => panel.querySelector(s));
    gsap.fromTo(panel.firstElementChild, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: FEEL.ui.in, ease: FEEL.ui.inEase });
  }
  panel.addEventListener('pointerdown', e => e.stopPropagation());

  return {
    setScore(n, pop) {
      scoreEl.textContent = n;
      if (pop && FEEL.enabled) gsap.fromTo(scoreEl, { scale: FEEL.ui.scorePop }, { scale: 1, duration: 0.2, ease: 'back.out(3)' });
    },
    setStage(s) { stageN.textContent = Math.min(s + 1, STAGES); pips.forEach((p, i) => { p.className = i < s ? 'done' : i === s ? 'now' : ''; }); },
    setShotsLeft(n) { shotsEl.textContent = n; },
    /** Rows the board can still descend before a block sits on the bottom row; null = no blocks. 0 = the next shot must clear that row. */
    setRows(n) {
      rowsEl.innerHTML = n === 0 ? '已貼底線' : `離底線 <b>${n == null ? '–' : n}</b> 列`;
      rowsEl.className = `rows${n === 0 ? ' last' : n != null && n <= 1 ? ' near' : ''}`;
    },
    setHint(text) { hint.textContent = text; },
    setOptions({ muted, low }) { muteBtn.innerHTML = `音效<b>${muted ? '關' : '開'}</b>`; lowBtn.innerHTML = `特效<b>${low ? '低' : '高'}</b>`; },
    setDc(text) { const d = q('.dc'); d.hidden = false; d.textContent = text; },

    /** A wasted shot: the shots counter flinches. */
    whiff() {
      shotsBox.classList.add('whiff'); setTimeout(() => shotsBox.classList.remove('whiff'), 400);
      if (FEEL.enabled) gsap.fromTo(shotsBox, { x: -FEEL.whiff.hudShake }, { x: 0, duration: 0.3, ease: 'elastic.out(1, 0.3)' });
    },
    /** Floating score text at a world position. */
    popup(x, y, text) {
      const p = el('span', 'pop', text);
      p.style.left = `${x}px`; p.style.top = `${y}px`;
      pops.appendChild(p);
      gsap.fromTo(p, { y: 0, opacity: 1, scale: 0.7 }, { y: -FEEL.break.popRise, opacity: 0, scale: 1, duration: FEEL.break.popDur, ease: 'power2.out', onComplete: () => p.remove() });
    },
    /** Stage-clear stamp. */
    stamp(stage, saved, bonus, S) {
      stampEl.innerHTML = `<b>第 ${stage} 段 清空</b><span>省下 ${saved} 發　+${bonus}</span>`;
      gsap.timeline()
        .fromTo(stampEl, { scale: FEEL.enabled ? 1.6 : 1, opacity: 0, rotation: -6 }, { scale: 1, opacity: 1, rotation: -3, duration: S.stampIn, ease: 'back.out(2)' })
        .to(stampEl, { opacity: 0, duration: S.stampOut, ease: 'power2.in' }, `+=${S.stampHold}`);
    },

    showStart({ puzzle, best }) {
      show(`<div class="card">
        <h1>折光</h1><p class="sub">第 ${puzzle} 題${best == null ? '' : `　最佳 ${best} 分`}</p>
        <ul>
          <li><b>拖曳</b>瞄準，<b>放手</b>發射。◀ ▶ 微調一格。</li>
          <li><i class="lg" aria-hidden="true"></i>有<b>銀色鏡面</b>的那一面會把光彈開；從其他面射進去，晶塊才會碎。</li>
          <li>每發之後晶塊下降一列，碰到底線就結束。</li>
        </ul>
        <details class="rules"><summary>計分方式</summary>
          <p>越後面的段分數越高：第 n 段每塊 <b>${BREAK_SCORE} × n</b> 分；清空一段，每省一發 <b>${SHOT_BONUS} × n</b> 分（每段 ${STAGE_SHOTS} 發）。光最多反彈 <b>${MAX_BOUNCES}</b> 次。滿分 ${MAX_SCORE}。</p>
        </details>
        <button class="primary go" type="button">開始</button></div>`,
      $ => $('.go').addEventListener('click', on.start));
    },
    showResult({ cleared, score, b, best, isBest, puzzle, verified }) {
      show(`<div class="card">
        <h1>${cleared ? '全部清空！' : '碰到底線了'}</h1>
        <p class="total">${score}<small> 分</small></p>
        <div class="bar" aria-hidden="true"><i style="width:${Math.min(100, score * 100 / MAX_SCORE).toFixed(1)}%"></i></div>
        <p class="of">滿分 ${MAX_SCORE}</p>
        ${isBest ? '<p class="best new">新的最佳紀錄</p>' : `<p class="best">最佳 ${best} 分</p>`}
        <button class="primary again" type="button">再來一局</button>
        <table>
          <tr><td>打碎</td><td>${b.broken} 塊</td><td>+${b.breakPts}</td></tr>
          <tr><td>省下</td><td>${b.savedShots} 發</td><td>+${b.shotBonus}</td></tr>
          <tr><td>落空</td><td>${b.wasted} 發</td><td>—</td></tr>
          <tr><td>進度</td><td>${cleared ? `${STAGES} 段全清` : `第 ${b.stage + 1} 段`}</td><td></td></tr>
        </table>
        <button class="next" type="button">下一題</button>
        <p class="fine">第 ${puzzle} 題　${verified ? '重播驗證通過 ✓' : '重播驗證失敗'}</p></div>`,
      $ => { $('.again').addEventListener('click', on.again); $('.next').addEventListener('click', on.next); });
    },
    hidePanel() { panel.hidden = true; panel.innerHTML = ''; },
    get panelOpen() { return !panel.hidden; },
  };
}
