import { playScoreTick, playSound } from "./sounds.js";

let runningAnimation = null;
let cssInstalled = false;

function installAnimationCss() {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement("style");
  style.textContent = `
    .score-row { opacity: 0; transform: scale(.6) rotate(var(--score-tilt, 0deg)); transform-origin: center; }
    .score-row.score-row-in { opacity: 1; animation: scoreRowPop .48s cubic-bezier(.2,1.65,.35,1) both; }
    @keyframes scoreRowPop { 0% { transform: scale(.6) rotate(var(--score-tilt, 0deg)); } 72% { transform: scale(1.12) rotate(var(--score-tilt, 0deg)); } 100% { transform: scale(1) rotate(0); } }
    .rank-stamp { position: relative; display: inline-flex; align-items: center; gap: 8px; opacity: 0; transform: scale(2.4) rotate(-5deg); transform-origin: center; overflow: visible; }
    .rank-stamp.rank-slam { opacity: 1; animation: rankStampSlam .5s cubic-bezier(.16,1.8,.28,1) both, rankIdleFloat 2.8s ease-in-out .5s infinite; }
    .rank-stamp.rank-stamp-idle { opacity: 1; animation: rankIdleFloat 2.8s ease-in-out infinite; }
    @keyframes rankStampSlam { 0% { transform: scale(2.4) rotate(-7deg); } 65% { transform: scale(.92) rotate(3deg); } 100% { transform: scale(1) rotate(0); } }
    @keyframes rankIdleFloat { 0%,100% { translate: 0 0; rotate: 0deg; } 50% { translate: 0 -5px; rotate: -1deg; } }
    .score-shake { animation: scoreShake .42s linear; }
    .score-shake-p { animation: scoreShakePerfect .62s linear; }
    @keyframes scoreShakePerfect { 0%,100% { translate:0 0; } 10% {translate:-11px 4px;} 20% {translate:12px -5px;} 30% {translate:-10px -4px;} 40% {translate:11px 5px;} 50% {translate:-8px 2px;} 60% {translate:8px -3px;} 70% {translate:-6px 0;} 80% {translate:5px 2px;} 90% {translate:-2px -1px;} }
    @keyframes scoreShake { 0%,100% { translate: 0 0; } 15% { translate: -5px 2px; } 30% { translate: 5px -2px; } 45% { translate: -4px -1px; } 60% { translate: 4px 2px; } 75% { translate: -2px 0; } }
    .rank-particles { position: relative; display: inline-block; width: 0; height: 0; pointer-events: none; }
    .rank-particles i { --angle: 0deg; --hue: 50; position: absolute; left: 0; top: 0; width: 9px; height: 9px; border: 2px solid hsl(var(--hue) 100% 65%); background: hsl(var(--hue) 100% 78%); box-shadow: 0 0 12px hsl(var(--hue) 100% 65%); animation: rankParticle .7s ease-out forwards; }
    @keyframes rankParticle { from { opacity: 1; transform: rotate(var(--angle)) translate(0) scale(1); } to { opacity: 0; transform: rotate(var(--angle)) translate(70px) rotate(160deg) scale(.1); } }
    .rank-stamp.rank-s img.rank-badge { animation: bronzePulse 1.25s ease-in-out infinite alternate; filter: sepia(.75) saturate(1.4) brightness(1.08) drop-shadow(0 0 8px rgba(190,115,55,.9)); }
    .rank-stamp.rank-splus img.rank-badge { animation: silverPulse 1.15s ease-in-out infinite alternate; filter: grayscale(.9) brightness(1.25) drop-shadow(0 0 9px rgba(220,235,255,.95)); }
    .rank-stamp.rank-p img.rank-badge { animation: goldPulse 1s ease-in-out infinite alternate; filter: sepia(.8) saturate(1.8) brightness(1.12) drop-shadow(0 0 12px rgba(255,201,54,.95)); }
    @keyframes bronzePulse { from { filter: sepia(.6) saturate(1.05) brightness(.95) drop-shadow(0 0 4px rgba(174,104,46,.55)); } to { filter: sepia(.85) saturate(1.5) brightness(1.2) drop-shadow(0 0 11px rgba(219,145,76,1)); } }
    @keyframes silverPulse { from { filter: grayscale(.8) brightness(1.05) drop-shadow(0 0 4px rgba(190,210,235,.6)); } to { filter: grayscale(.95) brightness(1.45) drop-shadow(0 0 12px rgba(240,248,255,1)); } }
    @keyframes goldPulse { from { filter: sepia(.65) saturate(1.4) brightness(1) drop-shadow(0 0 5px rgba(255,190,35,.65)); } to { filter: sepia(1) saturate(2) brightness(1.35) drop-shadow(0 0 15px rgba(255,221,87,1)); } }
    .run-order-ranks { display:flex; justify-content:center; align-items:center; gap:16px; flex-wrap:wrap; }
    .order-rank { opacity:0; transform:scale(.55) rotate(-4deg); min-width:90px; padding:7px 10px; border:3px solid #111; background:#fff6dc; color:#201a13; box-shadow:3px 3px #000; }
    .order-rank.order-rank-in { opacity:1; animation:scoreRowPop .45s cubic-bezier(.2,1.65,.35,1) both; }
    .order-rank b { display:block; font: bold 25px Consolas,monospace; }
    .order-rank small { display:block; font:11px Consolas,monospace; }
    .final-rank-wrap { min-height:72px; display:flex; justify-content:center; align-items:center; gap:12px; }
    .final-rank-wrap .rank-stamp { font-size:28px; }
  `;
  document.head.appendChild(style);
}

function wait(ms, state) {
  if (state.skip) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      state.waiters.delete(done);
      resolve();
    }
    state.waiters.add(done);
  });
}

function formatNumber(value, prefix, suffix) {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}${prefix || ""}${Math.abs(rounded).toLocaleString()}${suffix || ""}`;
}

function setTargetValue(element) {
  const value = Number(element.dataset.value || 0);
  element.textContent = formatNumber(value, element.dataset.prefix, element.dataset.suffix);
}

function animateNumber(element, state) {
  const target = Number(element.dataset.value || 0);
  const prefix = element.dataset.prefix || "";
  const suffix = element.dataset.suffix || "";
  if (!Number.isFinite(target)) return Promise.resolve();
  return new Promise(resolve => {
    const started = performance.now();
    const duration = 520;
    let lastTick = -1;
    function frame(now) {
      if (state.skip) {
        setTargetValue(element);
        resolve();
        return;
      }
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = target * eased;
      element.textContent = formatNumber(current, prefix, suffix);
      const tickBucket = Math.floor(progress * 9);
      if (tickBucket > lastTick && tickBucket < 9) {
        lastTick = tickBucket;
        playScoreTick(390 + tickBucket * 48);
      }
      if (progress >= 1) {
        setTargetValue(element);
        resolve();
      } else {
        requestAnimationFrame(frame);
      }
    }
    requestAnimationFrame(frame);
  });
}

function makeParticles(root, isPerfect) {
  const target = root.querySelector("[data-final-rank], [data-rank-stamp]");
  if (!target) return;
  const wrapper = document.createElement("span");
  wrapper.className = "rank-particles";
  const count = isPerfect ? 28 : 14;
  for (let i = 0; i < count; i++) {
    const particle = document.createElement("i");
    particle.style.setProperty("--angle", `${(360 / count) * i}deg`);
    particle.style.setProperty("--hue", String(isPerfect ? (i * 31) % 360 : 42 + (i % 4) * 10));
    particle.style.transform = `rotate(${(360 / count) * i}deg)`;
    wrapper.appendChild(particle);
  }
  target.appendChild(wrapper);
  setTimeout(() => wrapper.remove(), 900);
}

function slamRank(root, badge, state, isFinal = false) {
  if (!badge) return;
  badge.classList.add("rank-slam");
  if (isFinal) badge.dataset.finalRank = "true";
  const isPerfect = badge.classList.contains("rank-p") || badge.dataset.rank === "P";
  root.classList.remove("score-shake", "score-shake-p");
  void root.offsetWidth;
  root.classList.add(isPerfect ? "score-shake-p" : "score-shake");
  makeParticles(root, isPerfect);
  playSound("impact", isPerfect ? 1 : 0.75);
  if (isPerfect) {
    for (let i = 0; i < 2; i++) setTimeout(() => {
      root.classList.remove("score-shake", "score-shake-p");
      void root.offsetWidth;
      root.classList.add("score-shake-p");
    }, 130 + i * 140);
  }
}

export function animateScoringPage(root, { finalRun = false } = {}) {
  if (!root) return;
  installAnimationCss();
  if (runningAnimation) runningAnimation.finish();

  const state = {
    skip: false,
    waiters: new Set(),
    finish: null,
    stage: "rows",
  };
  runningAnimation = state;
  const clickHandler = event => {
    if (state.stage === "idle" || state.skip) return;
    state.skip = true;
    for (const done of [...state.waiters]) done();
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  };
  const keyHandler = event => {
    if (event.key !== "Enter" || state.stage === "idle" || state.skip) return;
    state.skip = true;
    for (const done of [...state.waiters]) done();
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  };
  root.addEventListener("click", clickHandler, true);
  window.addEventListener("keydown", keyHandler, true);

  state.finish = () => {
    state.skip = true;
    for (const done of [...state.waiters]) done();
  };

  (async () => {
    const rows = [...root.querySelectorAll(".score-row")];
    for (const number of root.querySelectorAll("[data-score-number]")) {
      number.textContent = formatNumber(0, number.dataset.prefix, number.dataset.suffix);
    }
    state.stage = "tally";
    const numberAnimations = [];
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      row.style.setProperty("--score-tilt", `${(Math.random() * 6 - 3).toFixed(2)}deg`);
      row.classList.add("score-row-in");
      const number = row.querySelector("[data-score-number]");
      // Start the numeric tally in the same frame that its row pops into view.
      if (number) numberAnimations.push(animateNumber(number, state));
      await wait(250, state);
      if (state.skip) break;
    }
    await Promise.all(numberAnimations);
    if (state.skip) {
      for (const number of root.querySelectorAll("[data-score-number]")) setTargetValue(number);
    }

    const orderBadges = finalRun ? [...root.querySelectorAll("[data-order-rank]")] : [];
    if (orderBadges.length) {
      state.stage = "rank";
      for (const badge of orderBadges) {
        badge.classList.add("order-rank-in");
        await wait(230, state);
      }
    }

    const rankBadge = root.querySelector(finalRun ? "[data-final-rank]" : "[data-rank-stamp]");
    state.stage = "rank";
    await wait(250, state);
    slamRank(root, rankBadge, state, finalRun);
    state.stage = "idle";
    root.removeEventListener("click", clickHandler, true);
    window.removeEventListener("keydown", keyHandler, true);
    if (runningAnimation === state) runningAnimation = null;
  })();
}
