import { game } from "./state.js";
import { calculateFinalRunRank } from "./rankSystem.js";
import { animateScoringPage } from "./scoringAnimation.js";
import { playSound } from "./sounds.js";

const overlay = document.getElementById("overlay");
let onPick = null;
let onResume = null;
let uiActions = {};
let shopActions = {};
let shopkeeperFrameTimer = null;
let shopkeeperTypeTimer = null;

function stopShopkeeperAnimation() {
  if (shopkeeperFrameTimer !== null) clearInterval(shopkeeperFrameTimer);
  if (shopkeeperTypeTimer !== null) clearInterval(shopkeeperTypeTimer);
  shopkeeperFrameTimer = null;
  shopkeeperTypeTimer = null;
}

function rankImagePath(rank) {
  const key = rank === "S+" ? "splus" : String(rank || "D").toLowerCase();
  return `assets/ui/ranks/rank_${key}.png`;
}

function rankImage(rank, className = "rank-badge") {
  const safeRank = escapeHtml(rank || "D");
  return `<img class="${className}" src="${rankImagePath(rank)}" alt="Rank ${safeRank}" title="Rank ${safeRank}">`;
}

function startShopkeeperAnimation(shop) {
  stopShopkeeperAnimation();
  const sprite = overlay.querySelector("#shopkeeperSprite");
  const dialogue = overlay.querySelector("#shopkeeperDialogue");
  if (!sprite || !dialogue) return;

  const mood = ["sad", "happy"].includes(shop.reaction) ? shop.reaction : "default";
  const message = String(shop.dialogue || "");
  const idleFrames = [1, 2, 3, 4, 5, 4, 3, 2];
  const talkingFrames = [
    "default_1", "default_2_talk", "default_3", "default_4_talk",
    "default_5", "default_4_talk", "default_3", "default_2_talk",
  ];
  const moodBase = mood === "sad" ? "sad" : mood === "happy" ? "happy" : "";
  let frameIndex = 0;
  let talkFrame = 0;
  let charIndex = 0;
  const talkDuration = 145;
  let typing = message.length > 0;

  function setFrame(name) {
    if (!sprite) return;
    const path = `assets/shopkeeper/${name}.png`;
    if (sprite.getAttribute("src") !== path) sprite.setAttribute("src", path);
  }

  function renderFrame() {
    if (typing) {
      if (moodBase) {
        setFrame(moodBase === "sad" ? (talkFrame % 2 ? "sad reaction/sad_talk" : "sad reaction/sad")
          : (talkFrame % 2 ? "happy/happy_talk" : "happy/happy"));
      } else {
        setFrame(talkingFrames[talkFrame % talkingFrames.length]);
      }
      talkFrame++;
      return;
    }
    if (moodBase) {
      setFrame(moodBase === "sad" ? "sad reaction/sad" : "happy/happy");
    } else {
      const frame = idleFrames[frameIndex % idleFrames.length];
      setFrame(`default/default_${frame}`);
      frameIndex++;
    }
  }

  // Idle cycles smoothly between frames 1-5 and back down. Talking frames only appear while typing.
  renderFrame();
  shopkeeperFrameTimer = setInterval(renderFrame, talkDuration);

  dialogue.textContent = "";
  if (!typing) return;
  shopkeeperTypeTimer = setInterval(() => {
    if (charIndex >= message.length) {
      typing = false;
      clearInterval(shopkeeperTypeTimer);
      shopkeeperTypeTimer = null;
      dialogue.textContent = message;
      renderFrame();
      return;
    }
    const character = message[charIndex++];
    dialogue.textContent += character;
    if (!/\s/.test(character)) {
      const meow = 1 + Math.floor(Math.random() * 4);
      playSound(`meow${meow}`, 0.2);
    }
  }, 31);
}

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

function tagText(tag) {
  if (tag.type === "statMod") return `${tag.stat} ${tag.isMultiplier ? "×" : "+"}${tag.value}`;
  if (tag.type === "onHitEffect") return `${tag.effectType} on ${tag.triggerSource}`;
  if (tag.type === "onKillEffect") return `${tag.effectType} on kill`;
  if (tag.type === "onDamageTaken") return `${tag.effectType} when hit`;
  if (tag.type === "projectileMod") return `${tag.modType} ${tag.value}`;
  if (tag.type === "auraEffect") return tag.effectType;
  if (tag.type === "sales") return `${tag.discountPercent}% ${tag.targetType} discount`;
  if (tag.type === "economyMod") return `${tag.modType} +${tag.value}`;
  if (tag.type === "foodPreservation") return "food preservation";
  if (tag.type === "activeTrigger") return `Active: ${tag.effectType}`;
  if (tag.type === "shopReroll") return `+${tag.value} shop reroll`;
  return tag.type || "tag";
}

export function setupUi(pickHandler, resumeHandler, actions = {}) {
  onPick = pickHandler;
  onResume = resumeHandler;
  uiActions = actions;

  overlay.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.action === "start-run") {
      overlay.style.display = "none";
      onPick?.();
    } else if (button.dataset.action === "menu") {
      showMenu();
    } else if (button.dataset.action === "resume") {
      onResume?.();
    } else if (button.dataset.action === "title") {
      showTitle();
    } else if (button.dataset.action === "continue") {
      uiActions.continueAfterResult?.();
    } else if (button.dataset.action === "finish-run") {
      uiActions.finishRun?.();
    } else if (button.dataset.titleAction) {
      const action = button.dataset.titleAction;
      uiActions.titleActions?.[action]?.();
    } else if (button.dataset.shopAction) {
      shopActions[button.dataset.shopAction]?.(button.dataset.category, button.dataset.id);
    }
  });
}

export function setupTitleActions(actions) {
  uiActions.titleActions = actions;
}

export function showTitle() {
  stopShopkeeperAnimation();
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>George Boole Simulator</h1>" +
    "<div class='title-buttons'>" +
      "<button class='btn' data-title-action='start'>Start New Run</button>" +
      "<button class='btn' data-title-action='button2'>Tutorial/Game mechanics</button>" +
      "<button class='btn' data-title-action='button3'>CREDITS</button>" +
    "</div>";

  /*
   * TITLE LOGO ANIMATION — intentionally disabled until the title layout is ready.
   * Run this only after startIntroCutscene() calls its completion callback.
   * The order is deliberately GEORGE, then BOOLE, then SIMULATOR.
   * GEORGE enters from the left, BOOLE from the right, SIMULATOR stamps down.
   * The music begins at the same moment as the first image so both stay synchronized.
   *
   * const stage = overlay;
   * stage.insertAdjacentHTML("afterbegin", `
   *   <div id="logoSequence" class="logo-sequence">
   *     <img id="logoGeorge" src="assets/GEEORGE.png" alt="GEORGE">
   *     <img id="logoBoole" src="assets/BOOLE.png" alt="BOOLE">
   *     <img id="logoSimulator" src="assets/SIMULATOR.png" alt="SIMULATOR">
   *   </div>
   * `);
   * const logoMusic = new Audio("assets/sfx/GEORGEBOOLESIMULATOR.mp3");
   * logoMusic.currentTime = 0;
   * logoMusic.play();
   * const logoGeorge = stage.querySelector("#logoGeorge");
   * const logoBoole = stage.querySelector("#logoBoole");
   * const logoSimulator = stage.querySelector("#logoSimulator");
   * logoGeorge.classList.add("logo-fly-in-left");
   * logoBoole.classList.add("logo-fly-in-right");
   * setTimeout(() => logoSimulator.classList.add("logo-stamp-down"), 650);
   */
}

export function showMenu() {
  stopShopkeeperAnimation();
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>George Boole Simulator</h1>" +
    "<p>You are instacarting. Complete four orders across two days, bag the groceries, and deliver them to the correct house. Watch out for the clones with rabies and rogue boole bots.</p>" +
    "<p class='keys'>WASD move | Mouse to aim | Click/Space attack | Right click/F alternate attack | 1-0 select inventory | E interact | Q drop selected item | Shift use Active | P/Escape pause</p>" +
    "<button class='btn' data-action='start-run'>Start Shopping</button>";
}

export function showButton2Page() { showPlaceholderPage1("Tutorial"); }
export function showButton3Page() { showPlaceholderPage2("Credits"); }

function showPlaceholderPage1(name) {
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>" + name + "</h1>" +
    "<h2>1-0 select slots | Q drops the selected slot | E interacts | WASD move | Mouse aim | Tab toggles the order scroll | Space/left click and F/right click attack | Shift uses a charged Active</h2>" +
    "<h2>Complete the store list, bag your groceries at checkout, then deliver the Bags item to the highlighted house before the 2-minute town timer expires.</h2>" +
    "<h2>Food changes temperature in store zones. Boolean requirements may ask for AND (both), OR (either), NOT(any item but that subtype), NOR(neither subtype), XOR(only one subtype), or NAND(not both subtypes) subtype combinations.</h2>" +
    "<button class='btn' data-action='title'>Back to Title</button>";
}

function showPlaceholderPage2(name) {
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>" + name + "</h1>" +
    "<h2>Music and original game code - Asa (visit his youtube at asadirectly for ost). Sprite designs, MOST Ideas, new updates, sfx, and voice acting - Locklan.</h2>" +
    "<button class='btn' data-action='title'>Back to Title</button>";
}

export function showPause(on) {
  if (on) stopShopkeeperAnimation();
  if (!on) {
    overlay.style.display = "none";
    return;
  }
  const passives = (game.passives || []).map(item =>
    `<span class="passive-icon" title="${escapeHtml(item.name)}: ${escapeHtml(item.description)}"><img src="assets/${escapeHtml(item.icon || "items/tag")}.png" alt=""><b>${escapeHtml(item.name)}</b></span>`
  ).join("");
  const actives = (game.activeItems || []).map(item =>
    `<div class="pause-active" title="${escapeHtml(item.description)}"><img src="assets/${escapeHtml(item.icon || "shop_items/study_tonic")}.png" alt="">${escapeHtml(item.name)} — ${item.charges || 0}/${item.maxCharges || 1} charges (Shift)</div>`
  ).join("");
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h2>Paused</h2>" +
    `<div class="pause-collection"><h3>Passives</h3><div class="passive-row">${passives || "<span>None yet</span>"}</div><h3>Actives</h3>${actives || "<span>None yet</span>"}</div>` +
    "<button class='btn' data-action='resume'>Resume</button>";
}

function readBestScore() {
  let best = 0;
  try {
    best = Number(localStorage.getItem("boole_best")) || 0;
    const legacyKeys = ["boole_best_bare", "boole_best_basket", "boole_best_cart"];
    for (const key of legacyKeys) best = Math.max(best, Number(localStorage.getItem(key)) || 0);
    localStorage.setItem("boole_best", String(best));
    for (const key of legacyKeys) localStorage.removeItem(key);
  } catch (error) { /* storage may be blocked */ }
  return best;
}

export function getRankClass(rank) {
  if (rank === "P") return "rank-p";
  if (rank === "S+") return "rank-splus";
  if (rank === "S") return "rank-s";
  if (rank === "A") return "rank-a";
  if (rank === "B") return "rank-b";
  if (rank === "C") return "rank-c";
  if (rank === "D") return "rank-d";
  if (rank === "F") return "rank-f";
  return "";
}

function scoreRow(label, value, prefix = "", suffix = "") {
  const numeric = Number(value) || 0;
  const sign = numeric < 0 ? "-" : "";
  const initial = `${sign}${prefix}${Math.abs(Math.round(numeric)).toLocaleString()}${suffix}`;
  return `<div class="score-row"><span>${escapeHtml(label)}</span><b><span data-score-number data-value="${numeric}" data-prefix="${escapeHtml(prefix)}" data-suffix="${escapeHtml(suffix)}">${initial}</span></b></div>`;
}

function rankStamp(rank, score, final = false) {
  const marker = final ? "data-final-rank" : "data-rank-stamp";
  return `<div class="rank-display rank-stamp ${getRankClass(rank)}" ${marker} data-rank="${escapeHtml(rank)}"><span>${final ? "FINAL RUN RANK:" : "YOUR RANK:"}</span>${rankImage(rank)}${score === undefined ? "" : `<small>(${score})</small>`}</div>`;
}

export function showResult(result) {
  let best = readBestScore();
  let newBest = false;
  try {
    if (result.won && result.total > best) {
      localStorage.setItem("boole_best", String(result.total));
      best = result.total;
      newBest = true;
    }
  } catch (error) { /* storage may be blocked */ }

  const bonuses = result.groceryBonuses || {};
  const booleanRows = (bonuses.booleanResults || []).map(row =>
    `<div class="score-detail-row"><span>${escapeHtml(row.requirement.label)}</span><span>${row.fulfilled ? "✓ +$4" : "✗ missed"}</span></div>`
  ).join("");
  overlay.style.display = "flex";
  overlay.innerHTML =
    `<h2>${result.won ? "Delivery complete" : "Order failed"} · Day ${result.day} · Order ${result.order}</h2>` +
    `<p>${escapeHtml(result.reason)}</p>` +
    rankStamp(result.rank, result.total) +
    `<div class='sheet score-sheet'>` +
      scoreRow("style", result.style) +
      scoreRow("time bonus", result.timeBonus, "+") +
      scoreRow("correct temperatures", bonuses.temperaturePoints || 0, "+") +
      scoreRow("correct variants", bonuses.variantPoints || 0, "+") +
      scoreRow("correct weights", bonuses.weightPoints || 0, "+") +
      scoreRow("Boolean bonuses", bonuses.booleanBonus || 0, "+") +
      scoreRow("extra quantity tips", bonuses.extraItemCashBonus || 0, "+$") +
      scoreRow("food condition", bonuses.conditionPoints || 0, "+") +
      scoreRow("base pay", result.basePay || 0, "$") +
      scoreRow("tip", result.tip || 0, "$") +
      scoreRow("money spent", -(result.spentPenalty || 0), "$") +
      scoreRow("missed order items", result.wrong) +
      scoreRow("deals found", result.deals) +
      scoreRow("Booles beaten", result.kills) +
      booleanRows +
      scoreRow("payout", result.payout || 0, "$") +
      scoreRow("score", result.total) +
      `<div class="score-detail-row"><span>personal best</span><span>${best}${newBest ? " (new!)" : ""}</span></div>` +
      (result.bonusPassive ? `<div class="score-detail-row"><b>bonus Passive</b><b>${escapeHtml(result.bonusPassive.name)}</b></div>` : "") +
    `</div>` +
    `<p class="keys">${result.bonusPassive ? "Rank reward: a Passive was added to your collection." : "Rank reward: no bonus Passive this time."}</p>` +
    `<div class='cards'><button class='btn' data-action='continue'>Continue</button><button class='btn' data-action='menu'>Main menu</button></div>`;
  animateScoringPage(overlay);
}

export function showEndOfRun(result) {
  const orderRanks = [...(game.orderRanks || [])].sort((a, b) => a.order - b.order);
  const rankBreakdown = orderRanks.map(entry =>
    `<div class="score-detail-row"><span>Day ${entry.day} · Order ${entry.order}</span>${rankImage(entry.rank, "rank-inline")}</div>`
  ).join("");
  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>END OF RUN</h1>" +
    `<h2>Day ${result.day} · Order ${result.order}</h2>` +
    `<p class="death-reason">${escapeHtml(result.reason || "George was defeated.")}</p>` +
    `<div class='sheet'><div><span>final score</span><span>${result.total}</span></div><div><span>rank</span>${rankImage(result.rank || "D", "rank-inline")}</div><div><span>Booles beaten</span><span>${result.kills}</span></div>${rankBreakdown}</div>` +
    "<p class='keys'>This run is over. George cannot continue shopping or make deliveries.</p>" +
    "<button class='btn' data-action='finish-run'>Return to Title</button>";
}

export function showShopPage(shop, salvageable, handlers) {
  shopActions = handlers || {};
  overlay.style.display = "flex";
  const title = shop.kind === "lunch" ? "Lunch Break Shop" : "Dinner Break Shop";
  const categories = [
    ["weapons", "Weapons"], ["passives", "Passives"], ["actives", "Actives"],
  ];
  const categoryHtml = categories.map(([key, name]) => {
    const cards = (shop.slots[key] || []).map(item => {
      const tags = (item.tags || []).map(tagText).join(" · ") || (item.isSlop ? "Random stat boost + HP" : "No tags");
      const icon = item.icon || "items/tag";
      return `<article class="shop-card" tabindex="0" title="${escapeHtml(item.description)}"><img src="assets/${escapeHtml(icon)}.png" alt=""><div class="shop-item-copy"><b>${escapeHtml(item.name)}</b><span>$${item.price}</span><p>${escapeHtml(item.description)}</p><small>${escapeHtml(tags)}</small></div><button class="btn shop-buy" data-shop-action="buy" data-category="${key}" data-id="${escapeHtml(item.id)}">Buy</button></article>`;
    }).join("") || "<p class='shop-empty'>No items currently on this shelf.</p>";
    return `<section class="shop-section"><div class="shop-heading"><h3>${name}</h3><button class="btn shop-reroll" data-shop-action="reroll" data-category="${key}">Reroll (${shop.rerolls})</button></div><div class="shop-items">${cards}</div></section>`;
  }).join("");

  const salvageHtml = (salvageable || []).map(item =>
    `<div class="salvage-row"><span>${escapeHtml(item.name)}</span><button class="btn" data-shop-action="salvage" data-category="${item.category}" data-id="${escapeHtml(item.id)}">Salvage</button></div>`
  ).join("") || "<span>No owned Weapons or Actives to salvage.</span>";

  const reaction = ["sad", "happy"].includes(shop.reaction) ? shop.reaction : "default";
  const initialSprite = reaction === "sad" ? "assets/shopkeeper/sad reaction/sad.png"
    : reaction === "happy" ? "assets/shopkeeper/happy/happy.png"
    : "assets/shopkeeper/default/default_1.png";
  overlay.innerHTML =
    `<div class="shop-page"><header class="shop-top"><div><h1>${title}</h1><p>${escapeHtml(shop.note)} · Day ${game.day} · Order ${game.order}</p></div><div class="shop-cash">$${game.money}</div></header>` +
    `<div class="shop-layout"><main class="shop-main"><div class="shop-category-grid">${categoryHtml}</div><section class="salvage-section"><h3>Salvage owned gear</h3>${salvageHtml}</section></main>` +
    `<aside class="shopkeeper-panel"><img id="shopkeeperSprite" class="shopkeeper" src="${initialSprite}" alt="Shopkeeper"><b class="shopkeeper-mood">SHOPKEEPER</b><span id="shopkeeperDialogue" class="shopkeeper-dialogue" aria-live="polite"></span></aside></div>` +
    `<footer class="shop-bottom"><span>Free rerolls remaining: ${shop.rerolls}</span><button class="btn" data-shop-action="finish">${game.order >= 4 ? "Finish Day 2" : "Continue to next order"}</button></footer></div>`;
  startShopkeeperAnimation({ ...shop, reaction });
}

export function showRunComplete() {
  const summary = calculateFinalRunRank(game.orderRanks || []);
  const runTotal = summary.entries.reduce((sum, entry) => sum + (Number(entry.total) || 0), 0);
  const orderCards = summary.entries.map(entry =>
    `<div class="order-rank ${getRankClass(entry.rank)}" data-order-rank><span>DAY ${entry.day} · ORDER ${entry.order}</span>${rankImage(entry.rank)}<small>${entry.total} points</small></div>`
  ).join("");
  const orderRows = summary.entries.map(entry =>
    scoreRow(`Day ${entry.day} · Order ${entry.order}`, entry.total)
  ).join("");

  overlay.style.display = "flex";
  overlay.innerHTML =
    "<h1>DAY 2 COMPLETE</h1>" +
    `<p>You completed the four-order route with $${game.money} remaining.</p>` +
    `<div class="run-order-ranks">${orderCards}</div>` +
    `<div class="sheet score-sheet final-score-sheet">${orderRows}${scoreRow("combined score", runTotal)}</div>` +
    `<div class="final-rank-wrap">${rankStamp(summary.finalRank, `average score ${summary.averageScore.toFixed(2)}`, true)}</div>` +
    `<p class="keys">A Final P requires P on all four orders. Otherwise the final rank is capped at S+.</p>` +
    `<div class='cards'><button class='btn' data-action='finish-run'>View Title</button></div>`;
  animateScoringPage(overlay, { finalRun: true });
}

