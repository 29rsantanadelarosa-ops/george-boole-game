import { game, say } from "./state.js";
import { ITEM_REGISTRY, getRegistryItem } from "./itemRegistry.js";
import { applyItemStatMods, getEconomyModifier, getSalesDiscount } from "./tagSystem.js";
import { rand } from "./helpers.js";

export function createShopPools() {
  return {
    weapons: { seen: [], depleted: [] },
    passives: { seen: [], depleted: [] },
    actives: { seen: [], depleted: [] },
  };
}

function ownedIds(category) {
  if (category === "weapons") return (game.george?.weaponSlots || []).filter(item => item?.kind === "weapon").map(item => item.id);
  if (category === "passives") return (game.passives || []).map(item => item.id);
  return (game.activeItems || []).map(item => item.id);
}

function drawCategory(category, count) {
  const poolState = game.shopPools[category];
  const registry = ITEM_REGISTRY[category];
  const owned = new Set([...ownedIds(category), ...poolState.depleted]);
  const shown = [];

  while (shown.length < count) {
    let candidates = registry.filter(item => !owned.has(item.id) && !poolState.seen.includes(item.id) && !shown.some(s => s.id === item.id));
    if (!candidates.length) {
      const remaining = registry.filter(item => !owned.has(item.id));
      if (!remaining.length) {
        while (shown.length < count) shown.push({ ...ITEM_REGISTRY.slop, category, isSlop: true, price: shopPrice(ITEM_REGISTRY.slop.price) });
        break;
      }
      // Every unseen item has appeared. Reset the unseen cycle; a larger lunch shelf
      // may now show an item again from the newly reshuffled pool.
      poolState.seen = poolState.seen.filter(id => owned.has(id));
      candidates = remaining;
    }
    const item = candidates[Math.floor(Math.random() * candidates.length)];
    poolState.seen.push(item.id);
    shown.push({ ...item, category, price: shopPrice(item.price) });
  }
  return shown;
}

function shopPrice(price) {
  const discount = getSalesDiscount("shopItems");
  return Math.max(1, Math.ceil(price * (1 - discount / 100)));
}

export function prepareShop(kind) {
  const count = kind === "lunch" ? 4 : 2;
  const rerolls = kind === "lunch" ? 1 : 0;
  const passiveRerolls = (game.passives || []).flatMap(item => item.tags || [])
    .filter(tag => tag.type === "shopReroll")
    .reduce((sum, tag) => sum + (tag.value || 0), 0);
  const extra = (game.shopExtraRerolls || 0) + passiveRerolls;
  game.shop = {
    kind,
    slots: {
      weapons: drawCategory("weapons", count),
      passives: drawCategory("passives", count),
      actives: drawCategory("actives", count),
    },
    rerolls: rerolls + extra,
    reaction: "default",
    dialogue: "Take a look.",
    note: kind === "lunch" ? "Full lunch stock" : "Smaller dinner stock",
  };
  game.shopExtraRerolls = 0;
  return game.shop;
}

function react(state, message) {
  if (game.shop) {
    game.shop.reaction = state;
    game.shop.dialogue = message || "";
  }
  if (message) say(message, 2);
}

function applySlop() {
  const stats = [
    ["moveSpeedMultiplier", 1.04],
    ["attackSpeedMultiplier", 1.05],
    ["damageMultiplier", 1.05],
  ];
  const [key, boost] = stats[Math.floor(Math.random() * stats.length)];
  game.statMods[key] *= boost;
  game.george.maxHp = (game.george.maxHp || 75) + 5;
  game.george.hp = Math.min(game.george.maxHp, game.george.hp + 5);
  game.slopBoosts = (game.slopBoosts || 0) + 1;
  return key.replace("Multiplier", "") + " increased";
}

export function buyShopItem(category, id) {
  const item = id === "slop" ? { ...ITEM_REGISTRY.slop, category, isSlop: true, price: ITEM_REGISTRY.slop.price } : getRegistryItem(category, id);
  const displayed = game.shop?.slots?.[category]?.find(entry => entry.id === id);
  if (!item || !displayed) return { ok: false, message: "That item is no longer in stock." };
  const price = displayed.price ?? item.price;
  if (game.money < price) {
    react("sad", "sorryyy you don't have enough");
    return { ok: false, message: "Not enough money." };
  }

  if (category === "weapons" && !game.george.weaponSlots.some(slot => !slot)) {
    react("sad", "Oh! You don't have a weapon slot open, but you can always salvage one!");
    return { ok: false, message: "Both weapon slots are occupied." };
  }
  if (category === "actives" && game.activeItems.length >= 1 + (game.statMods.activeSlots || 0)) {
    react("sad", "Your active slot is full!");
    return { ok: false, message: "Your active slot is full." };
  }

  game.money -= price;
  game.spent += price;
  if (id === "slop") {
    const boost = applySlop();
    react("happy", "You ate Slop. " + boost + ".");
  } else {
    const ownedItem = { ...item, originalPrice: item.price };
    if (category === "weapons") {
      const slot = game.george.weaponSlots.findIndex(value => !value);
      game.george.weaponSlots[slot] = { kind: "weapon", id: item.id, tags: item.tags || [], hooks: item.hooks || {}, originalPrice: item.price, shopOwned: true };
      applyItemStatMods(ownedItem);
    } else if (category === "passives") {
      game.passives.push(ownedItem);
      applyItemStatMods(ownedItem);
      const extraRerolls = item.tags.filter(tag => tag.type === "shopReroll").reduce((sum, tag) => sum + (tag.value || 0), 0);
      if (game.shop) game.shop.rerolls += extraRerolls;
      else game.shopExtraRerolls = (game.shopExtraRerolls || 0) + extraRerolls;
    } else {
      const maxCharges = item.maxCharges || 1;
      const initialCharge = item.startCharged === false ? 0 : maxCharges;
      game.activeItems.push({ ...ownedItem, charges: initialCharge, maxCharges, overtime: 0, killProgress: 0 });
      applyItemStatMods(ownedItem);
    }
    const poolState = game.shopPools[category];
    if (!poolState.depleted.includes(id)) poolState.depleted.push(id);
    react("happy", "Purchased " + item.name + ".");
  }
  game.shop.slots[category] = game.shop.slots[category].filter(entry => entry.id !== id);
  const registry = ITEM_REGISTRY[category];
  const allOwnedOrDepleted = registry.every(entry =>
    game.shopPools[category].depleted.includes(entry.id) || ownedIds(category).includes(entry.id)
  );
  if (allOwnedOrDepleted) {
    const targetCount = game.shop.kind === "lunch" ? 4 : 2;
    while (game.shop.slots[category].length < targetCount) {
      game.shop.slots[category].push({ ...ITEM_REGISTRY.slop, category, isSlop: true, price: shopPrice(ITEM_REGISTRY.slop.price) });
    }
  }
  return { ok: true };
}

export function rerollShopCategory(category) {
  if (!game.shop || !["weapons", "passives", "actives"].includes(category)) return false;
  if (game.shop.rerolls <= 0) {
    react("sad", "You only get one reroll.");
    return false;
  }
  const count = game.shop.kind === "lunch" ? 4 : 2;
  game.shop.rerolls--;
  game.shop.slots[category] = drawCategory(category, count);
  react("default", "The shopkeeper restocked the " + category + " shelf.");
  return true;
}

export function salvageOwned(category, id) {
  let owned = null;
  if (category === "weapons") {
    const index = game.george.weaponSlots.findIndex(item => item?.kind === "weapon" && item.id === id);
    if (index >= 0) {
      owned = game.george.weaponSlots[index];
      game.george.weaponSlots[index] = null;
    }
  } else if (category === "actives") {
    const index = game.activeItems.findIndex(item => item.id === id);
    if (index >= 0) owned = game.activeItems.splice(index, 1)[0];
  }
  if (!owned) return { ok: false };

  const basePrice = owned.originalPrice || getRegistryItem(category, id)?.price || 20;
  const boost = getEconomyModifier("salvageBonus");
  const percent = rand(0.2, 0.35) + boost;
  const refund = Math.max(1, Math.floor(basePrice * Math.min(0.7, percent)));
  applyItemStatMods(owned, -1);
  game.money += refund;
  const poolState = game.shopPools[category];
  poolState.depleted = poolState.depleted.filter(value => value !== id);
  poolState.seen = poolState.seen.filter(value => value !== id);
  react("happy", `Salvaged for $${refund}.`);
  return { ok: true, refund };
}

export function getSalvageableItems() {
  return [
    ...(game.george?.weaponSlots || []).filter(item => item?.kind === "weapon").map(item => ({ category: "weapons", id: item.id, name: getRegistryItem("weapons", item.id)?.name || item.id })),
    ...(game.activeItems || []).map(item => ({ category: "actives", id: item.id, name: item.name })),
  ];
}
