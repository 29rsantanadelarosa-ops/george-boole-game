import { game } from "./state.js";
import { VIEW_W, VIEW_H, MAX_HP, WORLD_W, WORLD_H } from "./config.js";
import { tickBuffers } from "./input.js";
import { updateFx } from "./fx.js";
import { updatePlayer } from "./player.js";
import { updateEnemies, updateSpawner, updateEnemyProjectiles } from "./enemies.js";
import { updateFood } from "./food.js";
import { zoneAt } from "./world.js";
import { holdingCart, heldBaskets, allCarried } from "./carry.js";
import { evaluateBooleanOrders } from "./booleanOrders.js";
import { ITEM_REGISTRY } from "./itemRegistry.js";
import { applyItemStatMods, updateTagAuras, getEconomyModifier } from "./tagSystem.js";
import { beginOvertime, updateOvertime } from "./overtime.js";
import { createTownEnemySwarms, updateTownEnemies } from "./townEnemies.js";
import { hurtGeorge, killEnemy, updatePlayerProjectiles } from "./combat.js";
import { calculateOrderRank } from "./rankSystem.js";
import { runItemHooks } from "./tagSystem.js";
import { addStyle } from "./state.js";

export function calculateGroceryBonuses() {
  const items = game.bagged || [];
  const required = game.required || [];
  const requirementsById = new Map();

  for (const requirement of required) {
    if (!requirementsById.has(requirement.id)) requirementsById.set(requirement.id, []);
    requirementsById.get(requirement.id).push(requirement);
  }

  const results = [];
  const extraResults = [];

  for (const [id, requirementGroup] of requirementsById) {
    const available = items.filter(item => item.id === id);
    // Requirements with explicit variants/weights get first choice of the
    // matching items. Every bagged item is allocated at most once.
    const orderedRequirements = [...requirementGroup].sort((a, b) => {
      const constraints = requirement =>
        (Object.keys(requirement.attributes || {}).length ? 2 : 0) +
        (requirement.weight !== null && requirement.weight !== undefined ? 1 : 0);
      return constraints(b) - constraints(a);
    });
    for (const requirement of orderedRequirements) {
      const hasVariant = Object.keys(requirement.attributes || {}).length > 0;
      const hasWeight = requirement.weight !== null && requirement.weight !== undefined;
      const hasTemperatureRequirement = requirement.requiredTemperature !== "any";
      let bestIndex = -1;
      let bestScore = -1;

      for (let index = 0; index < available.length; index++) {
        const item = available[index];
        const correctVariant = !hasVariant || Object.keys(requirement.attributes || {}).every(
          key => item.attributes?.[key] === requirement.attributes[key]
        );
        const correctWeight = !hasWeight || item.weight === requirement.weight;
        const correctTemperature = !hasTemperatureRequirement || item.temperature === requirement.requiredTemperature;
        const score = (correctVariant ? 4 : 0) + (correctWeight ? 2 : 0) + (correctTemperature ? 1 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
        }
      }

      const item = bestIndex >= 0 ? available.splice(bestIndex, 1)[0] : null;
      const correctTemperature = !!item && hasTemperatureRequirement && item.temperature === requirement.requiredTemperature;
      const correctVariant = !!item && hasVariant && Object.keys(requirement.attributes || {}).every(
        key => item.attributes?.[key] === requirement.attributes[key]
      );
      const correctWeight = !!item && hasWeight && item.weight === requirement.weight;

      results.push({
        required: requirement,
        item,
        correctTemperature,
        correctVariant,
        correctWeight,
        hasTemperatureRequirement,
        hasVariant,
        hasWeight,
        isExtra: false,
      });
    }

    // Anything left after satisfying the listed quantity is an extra item.
    // Extra quantity is valid when its temperature is correct; variant and
    // weight are intentionally not checked for these surplus copies.
    const temperatureRequirement = requirementGroup.find(row => row.requiredTemperature !== "any")?.requiredTemperature || "any";
    for (const item of available) {
      const hasTemperatureRequirement = temperatureRequirement !== "any";
      const extraResult = {
        required: requirementGroup[0],
        item,
        correctTemperature: hasTemperatureRequirement && item.temperature === temperatureRequirement,
        correctVariant: false,
        correctWeight: false,
        hasTemperatureRequirement,
        hasVariant: false,
        hasWeight: false,
        isExtra: true,
      };
      results.push(extraResult);
      extraResults.push(extraResult);
    }
  }

  const weightedResults = results.filter(result => !result.isExtra && result.hasWeight);
  const temperatureItems = results.filter(result => result.hasTemperatureRequirement);
  const temperaturePoints = results.filter(result => result.correctTemperature).length * 30;
  const variantPoints = results.filter(result => !result.isExtra && result.correctVariant).length * 25;
  // A no-weight order receives the same completed-category credit as an order
  // in which every required weighted item has the correct weight.
  const allCorrectWeights = weightedResults.length === 0 || weightedResults.every(result => result.correctWeight);
  const weightPoints = allCorrectWeights ? 25 : 0;
  const allCorrectTemperatures = temperatureItems.length > 0 && temperatureItems.every(result => result.correctTemperature);
  const allCorrectVariants = results.every(result => !result.hasVariant || result.correctVariant);
  const perfectTemperatureBonus = allCorrectTemperatures ? 30 : 0;
  const completeAccuracyBonus = allCorrectTemperatures && allCorrectVariants && allCorrectWeights ? 100 : 0;

  const booleanResults = evaluateBooleanOrders(game.booleanOrders, items);
  const booleanBonus = booleanResults.filter(result => result.fulfilled).length * 40;
  const booleanCashBonus = booleanResults.filter(result => result.fulfilled).length * 4;
  const booleanMisses = booleanResults.filter(result => !result.fulfilled).length;

  const regularRequirements = required.filter(row => !row.booleanRequirement);
  const missingBaseItems = regularRequirements.filter(requirement => {
    const row = results.find(result => result.required === requirement && !result.isExtra);
    return !row?.item;
  }).length;
  const totalMissingItems = missingBaseItems + booleanMisses;
  const missingItemPenalty = totalMissingItems * 65;

  const extraItems = extraResults.length;
  const extraItemPoints = extraItems * 10;
  const extraItemCashBonus = extraItems * 2;
  const freshItems = items.filter(item => !item.spoiled && !item.melted && !item.toxic && !item.wet).length;
  const conditionRate = items.length ? freshItems / items.length : 0;
  const conditionPoints = Math.round(conditionRate * 50);

  const total =
    temperaturePoints +
    variantPoints +
    weightPoints +
    perfectTemperatureBonus +
    completeAccuracyBonus +
    booleanBonus +
    extraItemPoints +
    conditionPoints -
    missingItemPenalty;

  return {
    temperaturePoints,
    variantPoints,
    weightPoints,
    perfectTemperatureBonus,
    completeAccuracyBonus,
    booleanResults,
    booleanBonus,
    booleanCashBonus,
    booleanMisses,
    missingBaseItems,
    totalMissingItems,
    missingItemPenalty,
    extraItems,
    extraItemPoints,
    extraItemCashBonus,
    conditionPoints,
    conditionRate,
    total,
    results,
    temperatureRate: temperatureItems.length
      ? results.filter(result => result.hasTemperatureRequirement && result.correctTemperature).length / temperatureItems.length
      : 1,
    allCorrectTemperatures,
    allCorrectVariants,
    allCorrectWeights,
    completeAccuracy: totalMissingItems === 0 && completeAccuracyBonus > 0,
  };
}

function awardPassive(rank) {
  const chances = { D: 0.04, C: 0.1, B: 0.2, A: 0.34, S: 0.5, "S+": 0.68, P: 0.82 };
  if (Math.random() >= chances[rank]) return null;
  const tierCaps = { D: 1, C: 1, B: 2, A: 2, S: 3, "S+": 3, P: 3 };
  const available = ITEM_REGISTRY.passives.filter(item => item.tier <= tierCaps[rank] && !(game.passives || []).some(owned => owned.id === item.id));
  if (!available.length) return null;
  const reward = available[Math.floor(Math.random() * available.length)];
  const owned = { ...reward, originalPrice: reward.price, bonusReward: true };
  game.passives.push(owned);
  applyItemStatMods(owned);
  if (game.shopPools?.passives && !game.shopPools.passives.depleted.includes(owned.id)) game.shopPools.passives.depleted.push(owned.id);
  return { id: owned.id, name: owned.name, tier: owned.tier };
}


export function finish(won, reason) {
  if (game.phase === "payout" || game.phase === "shop" || game.phase === "complete") return;
  const finishedPhase = game.phase;
  const timeRemaining = finishedPhase === "town" ? Math.max(0, game.townTime || 0) : Math.max(0, game.time || 0);
  game.running = false;
  game.overtime = false;
  game.phase = "payout";

  const groceryBonuses = calculateGroceryBonuses();
  const spentPenalty = game.spent * 2;
  const missedOrderItems = groceryBonuses.totalMissingItems;
  const rawTotal = Math.round(game.style + (won && groceryBonuses.totalMissingItems === 0 ? Math.round(timeRemaining * 2) : 0) + groceryBonuses.total - spentPenalty);
  const deliveredCount = (game.bagged || []).length;
  const terribleService = won && (deliveredCount === 0 || rawTotal < 0);
  if (terribleService) {
    won = false;
    reason = "The customer got too mad for terrible service, and murdered George boole.";
    game.runOver = true;
    if (game.george) game.george.hp = 0;
  }
  const isIncompleteOrder = groceryBonuses.totalMissingItems > 0;
  const timeBonus = won && !isIncompleteOrder ? Math.round(timeRemaining * 2) : 0;

  let accuracyChecks = 0;
  let accurateChecks = 0;
  for (const row of groceryBonuses.results) {
    accuracyChecks++;
    if (row.item) accurateChecks++;
    if (row.hasVariant) {
      accuracyChecks++;
      if (row.correctVariant) accurateChecks++;
    }
    if (row.hasWeight) {
      accuracyChecks++;
      if (row.correctWeight) accurateChecks++;
    }
  }
  for (const row of groceryBonuses.booleanResults) {
    accuracyChecks++;
    if (row.fulfilled) accurateChecks++;
  }

  const accuracyRate = accuracyChecks ? accurateChecks / accuracyChecks : 0;
  const rawBasePay = won ? 25 + game.order * 5 : 0;
  const missingCashDeduction = missedOrderItems * 12;
  const basePay = won ? Math.max(0, rawBasePay - missingCashDeduction) : 0;

  // Incomplete orders receive $0 tip.
  const rawTip = accuracyRate * 14 + groceryBonuses.temperatureRate * 8 + groceryBonuses.conditionRate * 8 + groceryBonuses.extraItems * 2 + groceryBonuses.booleanCashBonus + timeRemaining / 10;
  const tip = won && !isIncompleteOrder ? Math.max(0, Math.round(rawTip * (1 + getEconomyModifier("tipMultiplier")))) : 0;

  const payout = basePay + tip;
  const total = Math.round(game.style + timeBonus + groceryBonuses.total - spentPenalty);
  const rank = calculateOrderRank(total, groceryBonuses, {
    won,
    enteredOvertime: game.orderEnteredOvertime,
    damageTaken: game.orderDamageTaken,
  });
  const orderRankEntry = {
    order: game.order,
    day: game.day,
    total,
    rank,
    totalMissingItems: groceryBonuses.totalMissingItems,
    completeAccuracy: groceryBonuses.completeAccuracy,
  };
  game.orderRanks = (game.orderRanks || []).filter(entry => entry.order !== game.order);
  game.orderRanks.push(orderRankEntry);
  game.orderRanks.sort((a, b) => a.order - b.order);
  if (won) game.money += payout;
  const bonusPassive = won && !isIncompleteOrder ? awardPassive(rank) : null;

  game.result = {
    won,
    reason,
    day: game.day,
    order: game.order,
    style: Math.round(game.style),
    timeBonus,
    spentPenalty,
    groceryBonuses,
    groceryBonusTotal: groceryBonuses.total,
    basePay,
    tip,
    payout,
    booleanBonusCash: groceryBonuses.booleanCashBonus,
    extraItemCashBonus: groceryBonuses.extraItemCashBonus,
    wrong: game.stats.wrong + missedOrderItems,
    deals: game.stats.deals,
    kills: game.stats.kills,
    total,
    rank,
    orderDamageTaken: game.orderDamageTaken || 0,
    enteredOvertime: !!game.orderEnteredOvertime,
    deliveredCount,
    orderRanks: [...(game.orderRanks || [])],
    bonusPassive,
  };
  if (game.onEnd) game.onEnd(game.result);
}

function updateCamera(dt) {
  const g = game.george;
  const width = game.world?.width || WORLD_W;
  const height = game.world?.height || WORLD_H;
  const goalX = Math.max(0, Math.min(g.x - VIEW_W / 2 + g.vx * 0.2, width - VIEW_W));
  const goalY = Math.max(0, Math.min(g.y - VIEW_H / 2 + g.vy * 0.2, height - VIEW_H));
  const follow = Math.min(1, dt * 7);
  game.cam.x += (goalX - game.cam.x) * follow;
  game.cam.y += (goalY - game.cam.y) * follow;
}

function updateAllFood(dt) {
  for (const f of game.floor) {
    if (f.kind !== "item") continue;
    updateFood(f.item, dt, zoneAt(f.x, f.y, game.world), "floor");
  }

  const georgeZone = zoneAt(game.george.x, game.george.y, game.world);
  for (const item of game.george.items) if (item?.kind !== "bags") updateFood(item, dt, georgeZone, "inventory");

  if (game.cart) {
    const cartIsHeld = holdingCart();
    const cartZone = cartIsHeld ? georgeZone : zoneAt(game.cart.x, game.cart.y, game.world);
    for (const item of game.cart.items) if (item?.kind !== "bags") updateFood(item, dt, cartZone, "inventory");
  }

  const basketsHeld = heldBaskets();
  for (const basket of game.baskets || []) {
    const isHeld = basketsHeld.includes(basket);
    const basketZone = isHeld ? georgeZone : zoneAt(basket.x, basket.y, game.world);
    for (const item of basket.items) if (item?.kind !== "bags") updateFood(item, dt, basketZone, "inventory");
  }
}

function updateActiveRecharge(dt) {
  for (const active of game.activeItems || []) {
    if (active.chargeMode !== "overtime" || (active.charges || 0) >= (active.maxCharges || 1)) continue;
    active.overtime = (active.overtime || 0) + dt;
    if (active.overtime >= (active.chargeSeconds || 30)) {
      active.overtime = 0;
      active.charges = Math.min(active.maxCharges || 1, (active.charges || 0) + 1);
    }
  }
}

export function update(dt) {
  // Ignore invalid frame deltas and never advance gameplay during the brief
  // asynchronous interval where a new order has no player instance yet.
  if (!Number.isFinite(dt) || dt < 0) return;
  updateFx(dt);
  if (!game.running || game.paused || !game.george) return;
  if (game.hitstop > 0) {
    game.hitstop -= dt;
    return;
  }

  tickBuffers(dt);
  game.elapsed += dt;
  game.orderElapsed = (game.orderElapsed || 0) + dt;
  if (game.phase === "town") game.townPhaseElapsed = (game.townPhaseElapsed || 0) + dt;
  for (const entry of game.styleFeed || []) entry.time = Math.max(0, entry.time - dt);
  game.styleFeed = (game.styleFeed || []).filter(entry => entry.time > 0);
  if (game.phase === "store") game.time = Math.max(0, game.time - dt);
  if (game.phase === "town") game.townTime = Math.max(0, game.townTime - dt);
  game.comboT -= dt;
  if (game.comboT <= 0) game.combo = 0;
  game.nearMissCd -= dt;
  game.stylePulse = Math.max(0, game.stylePulse - dt * 4);
  game.msg.t -= dt;
  game.tv.t -= dt;
  game.tv.bounce = Math.max(0, game.tv.bounce - dt * 5);
  if (game.tv.t <= 0) game.tv.mood = "neutral";

  updatePlayer(dt);
  updatePlayerProjectiles(dt);
  runItemHooks("onUpdate", { game, george: game.george, dt });

  if (game.phase === "store") {
    if (!game.speedrunBonusAwarded && game.orderElapsed <= 30) {
      const carried = allCarried();
      const requiredCounts = new Map();
      for (const requirement of game.required || []) {
        if (requirement.booleanRequirement) continue;
        requiredCounts.set(requirement.id, (requiredCounts.get(requirement.id) || 0) + 1);
      }
      const collectedCounts = new Map();
      for (const item of carried) collectedCounts.set(item.id, (collectedCounts.get(item.id) || 0) + 1);
      const regularComplete = [...requiredCounts].every(([id, count]) => (collectedCounts.get(id) || 0) >= count);
      const booleanComplete = evaluateBooleanOrders(game.booleanOrders, carried).every(result => result.fulfilled);
      if (regularComplete && booleanComplete) {
        game.speedrunBonusAwarded = true;
        addStyle(100, "SPEEDRUN", game.george.x, game.george.y - 90);
      }
    }
    updateAllFood(dt);
    updateEnemies(dt);
    updateEnemyProjectiles(dt);
    updateSpawner(dt);
  } else if (game.phase === "town") {
    const destination = game.town?.destination;
    const hasBags = !!game.george.items.some(item => item?.kind === "bags") ||
      !!game.cart?.items.some(item => item?.kind === "bags") ||
      (game.baskets || []).some(basket => basket.items.some(item => item?.kind === "bags"));
    if (!game.speedrunBonusAwarded && game.townPhaseElapsed <= 15 && destination && hasBags &&
        Math.hypot(destination.x - game.george.x, destination.y - game.george.y) <= 155) {
      game.speedrunBonusAwarded = true;
      addStyle(100, "SPEEDRUN", game.george.x, game.george.y - 90, { allowTown: true });
    }
    if (!game.townEnemiesSpawned) {
      game.enemies = createTownEnemySwarms(game.world, game.george, 4);
      game.townEnemiesSpawned = true;
      game.townEnemySpawnT = 7.5;
    }
    updateTownEnemies(
      dt,
      game,
      (damage, x, y) => hurtGeorge(damage, "normal", x, y),
      enemy => killEnemy(enemy),
    );
  }
  updateTagAuras(dt);
  updateActiveRecharge(dt);
  updateCamera(dt);

  if (game.george.hp <= 0) {
    game.runOver = true;
    return finish(false, game.smiteReason || "George ran out of health");
  }
  if (game.endRequest) return finish(game.endRequest.won, game.endRequest.reason);

  // Both timed phases continue in Overtime instead of ending at 0:00.
  if (!game.overtime && game.phase === "store" && game.time <= 0) beginOvertime(game);
  if (!game.overtime && game.phase === "town" && game.townTime <= 0) beginOvertime(game);
  if (game.overtime && updateOvertime(game, dt)) {
    game.george.hp = 0;
    game.runOver = true;
    return finish(false, "George caught pnemonia and died");
  }
}
