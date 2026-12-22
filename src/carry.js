import { game } from "./state.js";
import { INVENTORY_SIZES } from "./config.js";
import { isFoodItem } from "./food.js";

function player() { return game.george; }
function unique(values) { return [...new Set(values.filter(Boolean))]; }

export function holdingCart() {
  const g = player();
  return !!game.cart && !game.cart.dropped && g.weaponSlots[0] === game.cart && g.weaponSlots[1] === game.cart;
}

export function heldBaskets() {
  const g = player();
  return unique(g.weaponSlots.filter(item => item && item.kind === "basket" && !item.dropped));
}

export function isFoodEntry(item) { return isFoodItem(item); }
export function isBagEntry(item) { return !!item && item.kind === "bags" && Array.isArray(item.items); }
export function isCarryableGrocery(item) { return isFoodEntry(item) || isBagEntry(item); }
export function isWeaponEntry(item) { return !!item && item.kind === "weapon"; }

function makeSlot(index, slotType, list, listIndex, container = null) {
  return { index, slotType, list, listIndex, item: list[listIndex] || null, container };
}

export function inventorySlots() {
  const g = player();
  const slots = [];
  for (let i = 0; i < INVENTORY_SIZES.weaponSlots; i++) slots.push(makeSlot(i, "weapon", g.weaponSlots, i));
  for (let i = 0; i < INVENTORY_SIZES.grocerySlots; i++) slots.push(makeSlot(INVENTORY_SIZES.weaponSlots + i, "food", g.items, i));

  if (holdingCart()) {
    for (let i = 0; i < INVENTORY_SIZES.cartSlots; i++) slots.push(makeSlot(INVENTORY_SIZES.weaponSlots + INVENTORY_SIZES.grocerySlots + i, "hybrid", game.cart.items, i, game.cart));
  } else {
    const baskets = heldBaskets();
    let index = INVENTORY_SIZES.weaponSlots + INVENTORY_SIZES.grocerySlots;
    for (const basket of baskets) for (let i = 0; i < INVENTORY_SIZES.basketSlots; i++) slots.push(makeSlot(index++, "food", basket.items, i, basket));
  }
  return slots;
}

export function getInventorySlot(index = player().selectedSlot) { return inventorySlots().find(slot => slot.index === index) || null; }
export function getSelectedSlot() { return getInventorySlot(player().selectedSlot); }
export function storedItemCount(carrier) { return carrier && Array.isArray(carrier.items) ? carrier.items.filter(Boolean).length : 0; }

export function allCarried() {
  const list = player().items.filter(isFoodEntry);
  if (game.cart && !game.cart.stolen) list.push(...game.cart.items.filter(isFoodEntry));
  for (const basket of game.baskets || []) if (!basket.stolen) list.push(...basket.items.filter(isFoodEntry));
  return list;
}

export function takeAllCarriedFood() {
  const collected = [];
  const containers = [player().items];
  if (game.cart && !game.cart.stolen && Array.isArray(game.cart.items)) containers.push(game.cart.items);
  for (const basket of game.baskets || []) if (!basket.stolen && Array.isArray(basket.items)) containers.push(basket.items);
  for (const items of containers) {
    for (let i = 0; i < items.length; i++) {
      if (isFoodEntry(items[i])) {
        collected.push(items[i]);
        items[i] = null;
      }
    }
  }
  return collected;
}

export function takeAllCarriedBags() {
  const collected = [];
  const containers = [player().items];
  if (game.cart && !game.cart.stolen && Array.isArray(game.cart.items)) containers.push(game.cart.items);
  for (const basket of game.baskets || []) if (!basket.stolen && Array.isArray(basket.items)) containers.push(basket.items);
  for (const items of containers) {
    for (let i = 0; i < items.length; i++) {
      if (isBagEntry(items[i])) {
        collected.push(items[i]);
        items[i] = null;
      }
    }
  }
  return collected;
}

export function haveItem(id) {
  return allCarried().some(item => item.id === id) || game.bagged.some(item => item.id === id);
}

export function listDone() {
  return game.required.every(required => game.bagged.some(item => item.id === required.id));
}

export function baggedCount() {
  return game.required.filter(required => game.bagged.some(item => item.id === required.id)).length;
}
