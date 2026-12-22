import { game } from "./runtimeState.js";
import { dist, clamp } from "./helpers.js";

/*
 * ITEM TAG DEFINITIONS
 * These small constructors keep registry entries declarative. A tag is plain
 * data; its consumer below decides how that data affects a mechanic.
 */
export const statMod = (stat, value, isMultiplier = false) => ({ type: "statMod", stat, value, isMultiplier });
export const onHitEffect = (effectType, triggerSource, baseChance, luckScaling = 0, duration = 2, magnitude = 1) => ({ type: "onHitEffect", effectType, triggerSource, baseChance, luckScaling, duration, magnitude });
export const onKillEffect = (effectType, baseChance, luckScaling = 0, value = 1) => ({ type: "onKillEffect", effectType, baseChance, luckScaling, value });
export const onDamageTaken = (effectType, baseChance, luckScaling = 0, value = 1) => ({ type: "onDamageTaken", effectType, baseChance, luckScaling, value });
export const projectileMod = (modType, value, baseChance = 1, luckScaling = 0) => ({ type: "projectileMod", modType, value, baseChance, luckScaling });
export const auraEffect = (effectType, radius, tickInterval, magnitude) => ({ type: "auraEffect", effectType, radius, tickInterval, magnitude });
export const sales = (targetType, discountPercent, baseChance = 1, luckScaling = 0) => ({ type: "sales", targetType, discountPercent, baseChance, luckScaling });
export const economyMod = (modType, value, baseChance = 1, luckScaling = 0) => ({ type: "economyMod", modType, value, baseChance, luckScaling });
export const foodPreservation = (rateMultiplier, toxicImmunityChance = 0, luckScaling = 0) => ({ type: "foodPreservation", rateMultiplier, toxicImmunityChance, luckScaling });
export const activeTrigger = (effectType, value, duration) => ({ type: "activeTrigger", effectType, value, duration });

// Overtime protection tags reduce the rate at which the lungs fill with water.
// rateMultiplier is a fill-rate multiplier: 0.8 means the lungs fill 20% slower.
export const overtimeBreathing = (affinity, rateMultiplier = 0.9) => ({
  type: "overtimeBreathing",
  affinity,
  rateMultiplier,
});
export const aquatic = (rateMultiplier = 0.9) => overtimeBreathing("aquatic", rateMultiplier);
export const breathing = (rateMultiplier = 0.85) => overtimeBreathing("breathing", rateMultiplier);
export const lungCapacity = (rateMultiplier = 0.8) => overtimeBreathing("lungCapacity", rateMultiplier);

export function rollChance(baseChance, luckStat = game?.statMods?.luck || 0, luckScaling = 0) {
  return Math.random() < clamp(Number(baseChance) + Number(luckStat || 0) * Number(luckScaling || 0), 0, 1);
}

// Collect all active item objects currently equipped/owned by George so custom
// item hooks can run alongside standard declarative tags.
export function allOwnedItems() {
  if (!game?.george) return [];
  return [
    ...(game.passives || []),
    ...(game.george.weaponSlots || []).filter(item => item?.kind === "weapon"),
    ...(game.activeItems || []),
  ];
}

/*
 * CUSTOM ITEM HOOK DISPATCHER
 * Allows any item in ITEM_REGISTRY to define an optional `hooks: { ... }` object
 * for unique, Isaac-style mechanics that go beyond standard tags.
 *
 * Supported hook names & context properties:
 *   onAttack(ctx)       -> { game, george, attack, slot, damageEnemiesInRadius, applyStatusInRadius }
 *   onHit(ctx)          -> { game, george, enemy, damage, angle, knock, source, damageEnemiesInRadius, applyStatusInRadius }
 *   onKill(ctx)         -> { game, george, enemy, damageEnemiesInRadius, applyStatusInRadius }
 *   onDamageTaken(ctx)  -> { game, george, damage, element, fromX, fromY, damageEnemiesInRadius } (mutate ctx.damage to alter damage taken)
 *   onUpdate(ctx)       -> { game, george, dt } (optional frame hook if called in your update loop)
 *   onActiveUse(ctx)    -> { game, george, active, damageEnemiesInRadius, applyStatusInRadius }
 */
export function runItemHooks(hookName, context = {}) {
  for (const item of allOwnedItems()) {
    const fn = item?.hooks?.[hookName];
    if (typeof fn === "function") fn({ ...context, item });
  }
}

// Collect tags from persistent/equipped player gear for the standard combat,
// economy, projectile, and aura systems. Overtime also scans carried slots in
// its own helper below so held items can grant breathing protection.
export function allPlayerTags() {
  if (!game?.george) return [];
  const tags = [];
  for (const item of game.passives || []) tags.push(...(item.tags || []));
  for (const item of game.george.weaponSlots || []) if (item?.kind === "weapon") tags.push(...(item.tags || []));
  for (const item of game.activeItems || []) tags.push(...(item.tags || []));
  return tags;
}

function luck() {
  return game?.statMods?.luck || 0;
}

/*
 * Overtime tag parsing is deliberately separate from allPlayerTags():
 * - Passive, Active, and equipped weapon items always count.
 * - Items in George's carried inventory count as held items.
 * - Contents of a currently held cart/basket count too.
 * - Tags on unheld floor items are never applied.
 *
 * Supported authored tags are overtimeBreathing("aquatic", 0.85),
 * overtimeBreathing("breathing", 0.8), or overtimeBreathing("lungCapacity", 0.75).
 * Multiple tags stack multiplicatively; the final rate is clamped to a safe range.
 */
export function getOvertimeLungRateMultiplier() {
  const g = game?.george;
  if (!g) return 1;

  const ownedItems = new Set([
    ...(game.passives || []),
    ...(game.activeItems || []),
    ...(g.weaponSlots || []),
    ...(g.items || []),
  ].filter(Boolean));

  // A cart or basket in a weapon slot is being held by George.
  for (const item of [...ownedItems]) {
    if (item?.kind === "cart" || item?.kind === "basket") {
      for (const stored of item.items || []) if (stored) ownedItems.add(stored);
    }
  }

  let rateMultiplier = 1;
  for (const item of ownedItems) {
    for (const tag of item?.tags || []) {
      const supportedType = tag.type === "overtimeBreathing" ||
        tag.type === "aquatic" || tag.type === "breathing" ||
        tag.type === "lungCapacity" || tag.type === "lung-capacity" || tag.type === "lung_capacity";
      if (!supportedType) continue;
      const value = Number(tag.rateMultiplier ?? tag.value ?? 1);
      if (Number.isFinite(value) && value > 0) {
        rateMultiplier *= clamp(value, 0.1, 1);
      }
    }
  }

  return clamp(rateMultiplier, 0.1, 1);
}

// Applies/removes statMod tags when equipment is gained, lost, or awarded.
export function applyItemStatMods(item, direction = 1) {
  if (!game.statMods) return;
  for (const tag of item?.tags || []) {
    if (tag.type !== "statMod") continue;
    const key = tag.stat;
    if (tag.isMultiplier) {
      const multiplierKey = key.endsWith("Multiplier") ? key : key + "Multiplier";
      const current = game.statMods[multiplierKey] ?? 1;
      game.statMods[multiplierKey] = current * (direction > 0 ? tag.value : 1 / Math.max(0.01, tag.value));
    } else {
      const nextValue = (game.statMods[key] || 0) + tag.value * direction;
      game.statMods[key] = key === "activeSlots" ? Math.max(0, nextValue) : nextValue;
      if (key === "maxHp" && game.george) {
        game.george.maxHp = Math.max(1, (game.george.maxHp || 75) + tag.value * direction);
        game.george.hp = Math.min(game.george.hp, game.george.maxHp);
      }
    }
  }
}

export function triggerOnHit(source, enemy) {
  for (const tag of allPlayerTags()) {
    if (tag.type !== "onHitEffect") continue;
    const sourceMatches = tag.triggerSource === source ||
      tag.triggerSource === "allPlayerDamage" ||
      (tag.triggerSource === "meleeOnly" && source === "melee");
    if (!sourceMatches) continue;
    if (!rollChance(tag.baseChance, luck(), tag.luckScaling)) continue;
    const magnitude = tag.magnitude ?? 1;
    if (tag.effectType === "poison") {
      enemy.poisonT = Math.max(enemy.poisonT || 0, tag.duration);
      enemy.poisonMagnitude = Math.max(enemy.poisonMagnitude || 0, magnitude);
    } else if (tag.effectType === "slow") {
      enemy.slow = Math.max(enemy.slow || 0, tag.duration);
      enemy.slowFactor = Math.min(enemy.slowFactor ?? 1, clamp(1 - 0.5 * magnitude, 0.1, 1));
    } else if (tag.effectType === "burn") {
      enemy.burnT = Math.max(enemy.burnT || 0, tag.duration);
      enemy.burnMagnitude = Math.max(enemy.burnMagnitude || 0, magnitude);
    } else if (tag.effectType === "freeze") {
      enemy.stun = Math.max(enemy.stun || 0, tag.duration * Math.max(0.1, magnitude));
    } else if (tag.effectType === "fear") {
      enemy.fearT = Math.max(enemy.fearT || 0, tag.duration);
      enemy.fearMagnitude = Math.max(enemy.fearMagnitude || 0, magnitude);
    }
  }
}

export function triggerOnKill() {
  if (getEconomyModifier("doubleCoinChance") > 0) game.money += 1;
  for (const tag of allPlayerTags()) {
    if (tag.type !== "onKillEffect" || !rollChance(tag.baseChance, luck(), tag.luckScaling)) continue;
    const value = tag.value || 1;
    if (tag.effectType === "dropCoin") game.money += value;
    else if (tag.effectType === "heal") game.george.hp = Math.min(game.george.maxHp || 75, game.george.hp + value);
    else if (tag.effectType === "tempSpeedBuff") game.george.status.speedBuff = Math.max(game.george.status.speedBuff || 0, value);
    else if (tag.effectType === "activeChargeBonus") chargeActive(value);
  }
}

export function triggerOnDamageTaken(damage) {
  let remaining = damage;
  for (const tag of allPlayerTags()) {
    if (tag.type !== "onDamageTaken" || !rollChance(tag.baseChance, luck(), tag.luckScaling)) continue;
    const value = tag.value || 1;
    if (tag.effectType === "shieldBlock") remaining = Math.max(0, remaining - value);
    else if (tag.effectType === "thornsDamage") {
      for (const enemy of [...game.enemies]) {
        if (dist(enemy, game.george) < 90) enemy.hp -= value;
      }
} else if (tag.effectType === "speedBurst") game.george.status.speedBuff = Math.max(game.george.status.speedBuff || 0, value);
else if (tag.effectType === "dropCoins") game.money += value;
}
return remaining;
}
export function getProjectileModifiers() {
return allPlayerTags().filter(tag => tag.type === "projectileMod" && rollChance(tag.baseChance, luck(), tag.luckScaling));
}
export function resolveProjectileProfile(modifiers = getProjectileModifiers()) {
const profile = { shots: 1, piercing: 0, homing: 0, splitOnHit: 0, sizeScale: 1, tags: modifiers };
for (const tag of modifiers) {
if (tag.modType === "multiShot") profile.shots += Math.max(1, Math.round(tag.value || 1));
else if (tag.modType === "piercing") profile.piercing += Math.max(0, tag.value || 0);
else if (tag.modType === "homing") profile.homing = Math.max(profile.homing, tag.value || 0);
else if (tag.modType === "splitOnHit") profile.splitOnHit = Math.max(profile.splitOnHit, tag.value || 1);
else if (tag.modType === "sizeScale") profile.sizeScale *= tag.value || 1;
}
return profile;
}
export function getSalesDiscount(targetType) {
let discount = 0;
for (const tag of allPlayerTags()) {
if (tag.type !== "sales" || (tag.targetType !== targetType && tag.targetType !== "both")) continue;
if (rollChance(tag.baseChance, luck(), tag.luckScaling)) discount += tag.discountPercent;
}
return clamp(discount, 0, 80);
}
export function getEconomyModifier(modType) {
let value = 0;
for (const tag of allPlayerTags()) {
if (tag.type === "economyMod" && tag.modType === modType && rollChance(tag.baseChance, luck(), tag.luckScaling)) value += tag.value;
}
return value;
}
export function getFoodPreservation() {
let rateMultiplier = 1;
let toxicImmunityChance = 0;
let toxicLuckScaling = 0;
for (const tag of allPlayerTags()) {
if (tag.type !== "foodPreservation") continue;
rateMultiplier *= tag.rateMultiplier || 1;
toxicImmunityChance += tag.toxicImmunityChance || 0;
toxicLuckScaling += tag.luckScaling || 0;
}
return { rateMultiplier: clamp(rateMultiplier, 0.1, 2), toxicImmunityChance: clamp(toxicImmunityChance, 0, 1), toxicLuckScaling };
}
export function updateTagAuras(dt) {
if (!game.auraTimers) game.auraTimers = {};
const tags = allPlayerTags().filter(tag => tag.type === "auraEffect");
for (let i = 0; i < tags.length; i++) {
const tag = tags[i];
const key = i + ":" + tag.effectType;
game.auraTimers[key] = (game.auraTimers[key] || 0) - dt;
if (game.auraTimers[key] > 0) continue;
game.auraTimers[key] = Math.max(0.1, tag.tickInterval);
if (tag.effectType === "chillFoodAura") {
for (const entry of game.floor || []) {
if (entry.kind === "item" && dist(entry, game.george) <= tag.radius && entry.item?.temperatureLevel !== undefined) {
entry.item.temperatureLevel = Math.max(0, entry.item.temperatureLevel - tag.magnitude);
entry.item.temperature = "cold";
}
}
} else {
for (const enemy of game.enemies || []) {
if (dist(enemy, game.george) > tag.radius) continue;
if (tag.effectType === "poisonAura") {
enemy.poisonT = Math.max(enemy.poisonT || 0, tag.tickInterval * 1.5);
enemy.poisonMagnitude = Math.max(enemy.poisonMagnitude || 0, tag.magnitude);
}
if (tag.effectType === "slowAura") {
enemy.slow = Math.max(enemy.slow || 0, tag.tickInterval * 1.5);
enemy.slowFactor = Math.min(enemy.slowFactor ?? 1, clamp(1 - 0.5 * tag.magnitude, 0.1, 1));
}
}
}
}
}
export function chargeActive(amount = 1) {
for (const active of game.activeItems || []) {
const max = active.maxCharges || 1;
active.charges = Math.min(max, (active.charges || 0) + amount);
}
}
export function useActiveItem(active, helpers = {}) {
let triggered = false;
if (typeof active?.hooks?.onActiveUse === "function") {
active.hooks.onActiveUse({ game, george: game.george, active, ...helpers });
triggered = true;
}
const tag = (active.tags || []).find(entry => entry.type === "activeTrigger");
if (!tag) return triggered;
const g = game.george;
if (tag.effectType === "heal") g.hp = Math.min(g.maxHp || 75, g.hp + tag.value);
else if (tag.effectType === "speed") g.status.speedBuff = Math.max(g.status.speedBuff || 0, tag.duration || 3);
else if (tag.effectType === "freezeEnemies") {
for (const enemy of game.enemies) enemy.stun = Math.max(enemy.stun || 0, tag.duration || 2);
} else if (tag.effectType === "coinBurst") game.money += tag.value || 5;
return true;
}