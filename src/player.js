import { game, say, setTv, addStyle } from "./state.js";
import { CARRIER_MOVEMENT, INVENTORY_SIZES, MAX_HP, POISON_AMOUNT, POISON_PERCENT, BURN_AMOUNT, BURN_PERCENT, Weapons } from "./config.js";
import { keys, mouse, buffer } from "./input.js";
import { dist, approach } from "./helpers.js";
import { moveBody } from "./world.js";
import {
  holdingCart,
  heldBaskets,
  inventorySlots,
  getSelectedSlot,
  isFoodEntry,
  isWeaponEntry,
  listDone,
  baggedCount,
  takeAllCarriedFood,
  takeAllCarriedBags,
  allCarried,
  isBagEntry,
  isCarryableGrocery,
} from "./carry.js";
import { tryAttack, hurtEnemy, hurtGeorge, damageEnemiesInRadius, applyStatusInRadius } from "./combat.js";
import { burst, floatText, shake } from "./fx.js";
import { playSound } from "./sounds.js";
import { startTownPhase } from "./state.js";
import { useActiveItem, applyItemStatMods } from "./tagSystem.js";
import { getRegistryItem } from "./itemRegistry.js";

function tickStatus(dt) {
  const g = game.george;
  const s = g.status;

  if (s.poison > 0) {
    s.poison -= dt;
    g.poisonTick += dt;
    if (g.poisonTick >= 1) {
      g.poisonTick -= 1;
      const damage = POISON_AMOUNT * POISON_PERCENT;
      hurtGeorge(damage, "chemical", g.x, g.y, { applyStatus: false });
    }
  }

  if (s.burn > 0) {
    s.burn -= dt;
    g.burnTick += dt;
    if (g.burnTick >= 2) {
      g.burnTick -= 2;
      const damage = BURN_AMOUNT * BURN_PERCENT;
      hurtGeorge(damage, "flaming", g.x, g.y, { applyStatus: false });
    }
  }

  if (s.frozen > 0) s.frozen -= dt;
  else if (s.chill > 0) s.chill -= dt;
  else g.chillHits = 0;
}

function movementProfile(g) {
  const profile = holdingCart()
    ? CARRIER_MOVEMENT.cart
    : heldBaskets().length
      ? CARRIER_MOVEMENT.basket
      : CARRIER_MOVEMENT.none;

  const weapon = g.weaponSlots.find(isWeaponEntry);
  const weaponDefinition = weapon ? Weapons.get(weapon.id) : null;
  const weaponMoveMultiplier = weaponDefinition?.multipliers?.moveSpeed ?? 1;

  const statMultiplier = game.statMods?.moveSpeedMultiplier || 1;
  const speedBuff = g.status.speedBuff > 0 ? 1.25 : 1;
  const has = id => (game.passives || []).some(item => item.id === id);
  const hpRatio = g.hp / Math.max(1, g.maxHp || MAX_HP);
  const conditionalSpeed = (has(">") && hpRatio > 0.9 ? 0.92 : 1) *
    (has("<") && hpRatio < 0.4 ? 1.18 : 1) *
    (has("=") && hpRatio >= 1 ? 1.04 : 1);
  const skateAcceleration = has("roller_skates") ? 0.42 : 1;
  return {
    moveSpeed: profile.moveSpeed * weaponMoveMultiplier * statMultiplier * speedBuff * conditionalSpeed,
    acceleration: profile.acceleration * skateAcceleration,
  };
}

function circleTouchesSolid(x, y, radius, solid) {
  if (!solid) return false;
  const nearestX = Math.max(solid.x0, Math.min(x, solid.x1));
  const nearestY = Math.max(solid.y0, Math.min(y, solid.y1));
  return (x - nearestX) ** 2 + (y - nearestY) ** 2 <= radius * radius;
}

function distanceFromSolid(x, y, solid) {
  const nearestX = Math.max(solid.x0, Math.min(x, solid.x1));
  const nearestY = Math.max(solid.y0, Math.min(y, solid.y1));
  return Math.hypot(x - nearestX, y - nearestY);
}

function checkChurchRam(prevX, prevY, preVx, preVy, dt, bumped, impactSpeed) {
  if (game.phase !== "town" || !holdingCart()) return;
  const church = (game.world?.props || []).find(prop => prop.type === "church");
  if (!church?.solid) return;

  const g = game.george;
  const attemptedPositions = [
    { x: prevX + preVx * dt, y: prevY },
    { x: g.x, y: prevY + preVy * dt },
    { x: prevX + preVx * dt, y: prevY + preVy * dt },
  ];
  const hitChurch = bumped && impactSpeed >= 90 && attemptedPositions.some(position =>
    circleTouchesSolid(position.x, position.y, g.r, church.solid)
  );

  if (!hitChurch) {
    if (distanceFromSolid(g.x, g.y, church.solid) > g.r + 48) game.churchRamLatched = false;
    return;
  }
  if (game.churchRamLatched) return;

  game.churchRamLatched = true;
  game.churchRamCount = (game.churchRamCount || 0) + 1;
  burst("ui/fx_impact", church.x, church.y - church.h * 0.35, 120, 0.3);
  shake(10);

  if (game.churchRamCount >= 2) {
    game.smiteReason = "Bronten smote George for ramming the church.";
    g.hp = 0;
    floatText(g.x, g.y - 88, "SMITTEN BY BRONTEN", "#fff2a0", 22);
    burst("ui/fx_vortex", g.x, g.y - 28, 160, 0.65);
    shake(24);
    say("BRONTEN HAS SMITTEN YOU!", 3);
  } else {
    floatText(g.x, g.y - 76, "BRONTEN IS WATCHING", "#fff2a0", 17);
    say("Bronten has noticed your disrespect.", 2.5);
  }
}

export function updatePlayer(dt) {
  const g = game.george;
  if (!g || !Number.isFinite(dt) || dt < 0) return;
  // Older saves / interrupted transitions may lack this field.
  if (!Number.isFinite(g.attackCd)) g.attackCd = 0;
  g.attackCd = Math.max(0, g.attackCd - dt);
  g.invuln -= dt;
  g.hurtAnim -= dt;

  if (g.swing) {
    g.swing.t += dt;
    if (g.swing.t >= g.swing.dur) g.swing = null;
  }

  tickStatus(dt);
  if (g.status.speedBuff > 0) g.status.speedBuff = Math.max(0, g.status.speedBuff - dt);

  if (keys.shift && !g.shiftWasDown) activateReadyItem();
  g.shiftWasDown = !!keys.shift;

  const activeSlotCount = inventorySlots().length;
  if (buffer.select !== null) {
    if (buffer.select < activeSlotCount) g.selectedSlot = buffer.select;
    buffer.select = null;
  }
  if (buffer.scroll !== 0 && activeSlotCount > 0) {
    const steps = buffer.scroll;
    g.selectedSlot = ((g.selectedSlot + steps) % activeSlotCount + activeSlotCount) % activeSlotCount;
    buffer.scroll = 0;
  }

  // Carrier types only change movement speed and acceleration.
  const movement = movementProfile(g);
  const hasLowHealthPassive = (game.passives || []).some(item => item.id === "<") && g.hp / Math.max(1, g.maxHp || MAX_HP) < 0.4;
  g.r = hasLowHealthPassive ? 10 : 14;
  const ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  const iy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
  const len = Math.hypot(ix, iy) || 1;
  const slow = g.status.frozen > 0 ? 0 : g.status.chill > 0 ? 0.55 : 1;
  const top = movement.moveSpeed * slow;

  g.vx = approach(g.vx, (ix / len) * top, movement.acceleration * dt);
  g.vy = approach(g.vy, (iy / len) * top, movement.acceleration * dt);

  // Capture position AND velocity BEFORE moveBody modifies them
  const prevX = g.x;
  const prevY = g.y;
  const preVx = g.vx;
  const preVy = g.vy;

  const bumped = moveBody(game.world, g, g.vx * dt, g.vy * dt);

  // Compare pre-collision velocity against actual distance moved
  const actualVx = dt > 0 ? (g.x - prevX) / dt : preVx;
  const actualVy = dt > 0 ? (g.y - prevY) / dt : preVy;
  const impactSpeed = Math.hypot(preVx - actualVx, preVy - actualVy);

  if (holdingCart() && bumped && !g.wasBumped && impactSpeed >= 90) {
    const cartAngle = g.moveAngle ?? Math.atan2(preVy, preVx);
    const cartX = g.x + Math.cos(cartAngle) * 32;
    const cartY = g.y + Math.sin(cartAngle) * 16;
    burst("ui/fx_impact", cartX, cartY - 30, 64, 0.2);
    shake(7);
    playSound("impact", 0.5);
  }

  checkChurchRam(prevX, prevY, preVx, preVy, dt, bumped, impactSpeed);
  g.wasBumped = bumped;

  g.speed = Math.hypot(g.vx, g.vy);
  if (g.speed > 8) g.moveAngle = Math.atan2(g.vy, g.vx);
  updateCartRamming(dt);
  updateRollerSkateRamming(dt);
  g.walk += g.speed * dt * 0.02;

  g.aim = Math.atan2(mouse.y + game.cam.y + 26 - g.y, mouse.x + game.cam.x - g.x);

  for (const hazard of game.world.hazards || []) {
    if (dist(hazard, g) >= hazard.r) continue;
    if (hazard.kind === "ice") g.status.chill = Math.max(g.status.chill, 1.2);
    else g.status.poison = Math.max(g.status.poison, 1.2);
  }

  if (buffer.attack > 0 || mouse.down || keys[" "]) {
    if (tryAttack("primary", buffer.attack > 0.12)) buffer.attack = 0;
  }
  if (buffer.alt > 0 || mouse.right || keys.f) {
    if (tryAttack("secondary", buffer.alt > 0.12)) buffer.alt = 0;
  }

  findTarget();

  if (buffer.interact > 0) {
    buffer.interact = 0;
    interact();
  }
  if (buffer.drop > 0) {
    buffer.drop = 0;
    dropSelected();
  }
}

function activateReadyItem() {
  const active = (game.activeItems || []).find(item => (item.charges || 0) > 0);
  if (!active) return say("no Active is charged");
  if (!useActiveItem(active, { damageEnemiesInRadius, applyStatusInRadius })) return say("that Active has no usable effect");
  active.charges--;
  setTv("happy", 0.9);
  say("used " + active.name);
  if (active.chargeMode === "singleUse") game.activeItems.splice(game.activeItems.indexOf(active), 1);
}

// Ramming damage scales with George's actual movement speed while holding the cart.
function updateCartRamming(dt) {
  if (!holdingCart()) return;
  const g = game.george;
  for (const enemy of [...game.enemies]) {
    enemy.cartHitCd = Math.max(0, (enemy.cartHitCd || 0) - dt);
    if (enemy.cartHitCd > 0 || g.speed < 90) continue;
    const cartAngle = g.moveAngle ?? Math.atan2(g.vy, g.vx);
    const cartX = g.x + Math.cos(cartAngle) * 32;
    const cartY = g.y + Math.sin(cartAngle) * 16;
    const cartPosition = { x: cartX, y: cartY };
    const d = dist(enemy, cartPosition);
    if (d > enemy.r + 24) continue;

    const damage = Math.max(1, Math.round(g.speed * 0.12));
    const angle = Math.atan2(enemy.y - cartY, enemy.x - cartX);
    enemy.cartHitCd = 0.65;
    hurtEnemy(enemy, damage, angle, 180 + g.speed * 0.45, { source: "cartRam" });
  }
}

// Finds the nearest thing E can interact with.
function updateRollerSkateRamming(dt) {
  const g = game.george;
  if (!(game.passives || []).some(item => item.id === "roller_skates")) return;
  if (holdingCart() || g.weaponSlots.some(isWeaponEntry) || g.speed < 205) return;
  for (const enemy of [...game.enemies]) {
    enemy.skateHitCd = Math.max(0, (enemy.skateHitCd || 0) - dt);
    if (enemy.skateHitCd > 0 || dist(enemy, g) > enemy.r + g.r + 13) continue;
    const damage = Math.max(3, Math.round((g.speed - 170) * 0.085));
    enemy.skateHitCd = 0.62;
    hurtEnemy(enemy, damage, Math.atan2(enemy.y - g.y, enemy.x - g.x), 110 + g.speed * 0.22, { source: "skateRam", sourceKey: "roller_skates" });
  }
}

function findTarget() {
  const g = game.george;
  if (game.phase === "town" && game.town?.destination) {
    const destination = game.town.destination;
    const hasBags = g.items.some(isBagEntry) || !!game.cart?.items.some(isBagEntry) || (game.baskets || []).some(basket => basket.items.some(isBagEntry));
    game.target = hasBags && dist(destination, g) < 155 ? { kind: "delivery", ref: destination } : null;
    return;
  }
  const selected = getSelectedSlot();
  const counter = game.world.props.find(prop => prop.type === "checkout" && dist(prop, g) < 120);
  if (counter && isFoodEntry(selected?.item)) {
    game.target = { kind: "checkout", ref: counter };
    return;
  }

  let best = null;
  let bestD = 42;

  for (const floorItem of game.floor) {
    const d = dist(floorItem, g);
    if (d < bestD) {
      best = { kind: floorItem.kind, ref: floorItem };
      bestD = d;
    }
  }

  if (game.cart && game.cart.dropped && !game.cart.stolen) {
    const d = dist(game.cart, g);
    if (d < Math.max(bestD, 54)) {
      best = { kind: "cart", ref: game.cart };
      bestD = d;
    }
  }

  for (const basket of game.baskets || []) {
    if (!basket.dropped || basket.stolen) continue;
    const d = dist(basket, g);
    if (d < Math.max(bestD, 48)) {
      best = { kind: "basket", ref: basket };
      bestD = d;
    }
  }

  const exitDoor = (game.world.props || []).find(prop => prop.type === "door" && dist(prop, g) < 95);
  if (!best && exitDoor) best = { kind: "door", ref: exitDoor };
  else if (!best && counter) best = { kind: "checkout", ref: counter };

  game.target = best;
}

function interact() {
  const target = game.target;
  const slot = getSelectedSlot();

  if (!target) {
    if (transferSelectedToHeldCarrier(slot)) return;
    return say("nothing to interact with");
  }

  if (target.kind === "item") buyItem(target.ref, slot);
  else if (target.kind === "weapon") grabWeapon(target.ref, slot);
  else if (target.kind === "potion") drinkPotion(target.ref);
  else if (target.kind === "cart" || target.kind === "basket") useCarrier(target.ref, slot);
  else if (target.kind === "checkout") checkoutSelected(slot);
  else if (target.kind === "door") exitStoreAnytime();
  else if (target.kind === "delivery") deliverBags();
}

function buyItem(floorItem, slot) {
  if (!slot || (slot.slotType !== "food" && slot.slotType !== "hybrid")) {
    return say("select a grocery slot");
  }
  if (slot.item) return say("selected slot is full");

  const cost = floorItem.paid ? 0 : floorItem.price;
  if (cost > game.money) {
    setTv("angry", 0.9);
    return say("too expensive");
  }

  game.money -= cost;
  game.spent += cost;
  slot.list[slot.listIndex] = floorItem.item;
  game.floor.splice(game.floor.indexOf(floorItem), 1);

  const activeSlots = inventorySlots().length;
  if (activeSlots > 0) selectNextSlot(slot.index, activeSlots);

  if (floorItem.paid) return;

  if (!game.required.some(item => item.id === floorItem.item.id)) {
    game.stats.wrong++;
    addStyle(-30, "wrong item", game.george.x, game.george.y - 74);
    setTv("angry", 1.3);
  } else {
    setTv("happy", 1);
    if (floorItem.discounted) {
      game.stats.deals++;
addStyle(20, "deal", game.george.x, game.george.y - 74);
}
}
}
function selectNextSlot(currentIndex, activeSlots) {
game.george.selectedSlot = (currentIndex + 1) % activeSlots;
}
function grabWeapon(floorWeapon, slot) {
if (!slot || (slot.slotType !== "weapon" && slot.slotType !== "hybrid")) {
return say("select a weapon slot");
}
if (slot.item && (slot.item.kind === "cart" || slot.item.kind === "basket")) {
return say("that slot is occupied by a carrier");
}
if (slot.item && isFoodEntry(slot.item)) {
return say("selected slot is full");
}
game.floor.splice(game.floor.indexOf(floorWeapon), 1);
// Swapping a weapon leaves the old one on the floor, as before.
if (isWeaponEntry(slot.item)) {
applyItemStatMods(slot.item, -1);
dropWeaponValue(slot.item, game.george.x, game.george.y);
}
const registryWeapon = getRegistryItem("weapons", floorWeapon.id);
slot.list[slot.listIndex] = {
kind: "weapon",
id: floorWeapon.id,
tags: floorWeapon.tags || registryWeapon?.tags || [],
hooks: floorWeapon.hooks || registryWeapon?.hooks || {},
originalPrice: floorWeapon.originalPrice || registryWeapon?.price || null,
shopOwned: !!floorWeapon.shopOwned,
breakChance: floorWeapon.breakChance ?? 0.005,
};
applyItemStatMods(slot.list[slot.listIndex]);
say(Weapons.get(floorWeapon.id).name);
}
function drinkPotion(floorPotion) {
const g = game.george;
game.floor.splice(game.floor.indexOf(floorPotion), 1);
g.hp = Math.min(g.maxHp || MAX_HP, g.hp + 35);
g.status.poison = 0;
g.status.burn = 0;
floatText(g.x, g.y - 74, "+35", "#7dff7d", 20);
setTv("happy", 1);
}
function getFirstEmpty(list) {
return list.findIndex(item => !item);
}
function storeSelectedInCarrier(carrier, slot) {
if (!slot || !slot.item) return false;
if (slot.container === carrier) return false;
const item = slot.item;
if (item.kind === "cart" || item.kind === "basket") return false;
if (carrier.kind === "basket" && !isCarryableGrocery(item)) {
say("baskets only hold groceries and Bags");
return true;
}
const index = getFirstEmpty(carrier.items);
if (index < 0) {
say(carrier.kind === "cart" ? "the cart is full" : "the basket is full");
return true;
}
carrier.items[index] = item;
slot.list[slot.listIndex] = null;
return true;
}
function takeCarrier(carrier, slot) {
const g = game.george;
if (!slot || slot.slotType !== "weapon") return say("select a weapon slot to take a carrier");
if (carrier.kind === "cart") {
if (g.weaponSlots.some(Boolean)) return say("both weapon slots must be empty to take the cart");
g.weaponSlots[0] = carrier;
g.weaponSlots[1] = carrier;
} else {
const weaponSlot = slot.listIndex;
if (g.weaponSlots[weaponSlot]) return say("that weapon slot is occupied");
g.weaponSlots[weaponSlot] = carrier;
}
carrier.dropped = false;
carrier.stolen = false;
setTv("happy", 0.8);
say(carrier.kind === "cart" ? "cart picked up" : "basket picked up");
}
function useCarrier(carrier, slot) {
if (slot?.item && slot.item !== carrier) {
if (storeSelectedInCarrier(carrier, slot)) return;
}
if (!slot?.item && slot?.slotType === "weapon") {
takeCarrier(carrier, slot);
return;
}
if (!slot?.item) return say("select an item to store, or an empty weapon slot to take it");
say("select an item to store in the carrier");
}
// E can transfer a selected item into a carrier already being held.
function transferSelectedToHeldCarrier(slot) {
if (!slot || !slot.item) return false;
if (holdingCart()) return storeSelectedInCarrier(game.cart, slot);
if (slot.slotType === "food" && isCarryableGrocery(slot.item)) {
const baskets = heldBaskets();
for (const basket of baskets) {
if (getFirstEmpty(basket.items) >= 0) return storeSelectedInCarrier(basket, slot);
}
if (baskets.length) {
say("the baskets are full");
return true;
}
}
return false;
}
function packItemsIntoBags(items) {
const packed = items.map(item => ({ ...item }));
game.bagged = packed.slice();
if (game.currentBags) {
game.currentBags.items = packed;
return game.currentBags;
}
const existingBag =
game.george.items.find(isBagEntry) ||
game.cart?.items.find(isBagEntry) ||
(game.baskets || []).flatMap(b => b.items).find(isBagEntry);
if (existingBag) {
existingBag.items = packed;
game.currentBags = existingBag;
return existingBag;
}
const bag = {
kind: "bags",
id: "bags",
name: "Bags",
items: packed,
originalTemperature: "cold",
temperature: "cold",
};
game.currentBags = bag;
const emptyDefaultSlot = game.george.items.findIndex(item => !item);
if (emptyDefaultSlot >= 0) {
game.george.items[emptyDefaultSlot] = bag;
return bag;
}
if (holdingCart()) {
const emptyCartSlot = game.cart.items.findIndex(item => !item);
if (emptyCartSlot >= 0) {
game.cart.items[emptyCartSlot] = bag;
return bag;
}
}
for (const basket of heldBaskets()) {
const emptyBasketSlot = basket.items.findIndex(item => !item);
if (emptyBasketSlot >= 0) {
basket.items[emptyBasketSlot] = bag;
return bag;
}
}
game.george.items[0] = bag;
return bag;
}
function checkoutSelected() {
const carried = allCarried();
const alreadyBagged = game.currentBags?.items || game.bagged || [];
if (!carried.length && !alreadyBagged.length) return say("there are no groceries to bag");
const newlyBagged = takeAllCarriedFood();
const combined = [...alreadyBagged, ...newlyBagged];
packItemsIntoBags(combined);
setTv("happy", 0.9);
say("bagged " + combined.length + " item(s) — head to the exit door");
}
function exitStoreAnytime() {
if (game.phase !== "store") return;
const alreadyBagged = game.currentBags?.items || game.bagged || [];
const remainingCarried = takeAllCarriedFood();
const combined = [...alreadyBagged, ...remainingCarried];
const bag = packItemsIntoBags(combined);
startTownPhase(bag);
}
function deliverBags() {
const bags = takeAllCarriedBags();
if (!bags.length) return say("you need to bring the Bags item to this house");
game.bagged = bags.flatMap(bag => bag.items || []);
game.currentBags = null;
game.delivered = true;
game.endRequest = { won: true, reason: "Bags delivered to " + game.town.destination.name };
}
function dropWeaponValue(weapon, x, y) {
game.floor.push({
kind: "weapon",
x: x + Math.cos(game.george.aim) * 22,
y: y + Math.sin(game.george.aim) * 14,
id: weapon.id,
tags: weapon.tags || [],
hooks: weapon.hooks || {},
originalPrice: weapon.originalPrice || null,
shopOwned: !!weapon.shopOwned,
breakChance: weapon.breakChance ?? 0.005,
dropped: true,
phase: 0,
});
}
function dropSelected() {
const g = game.george;
const slot = getSelectedSlot();
if (!slot || !slot.item) return say("nothing in that slot to drop");
const item = slot.item;
if (isBagEntry(item)) return say("Bags cannot be dropped");
const x = g.x + Math.cos(g.aim) * 34;
const y = g.y + Math.sin(g.aim) * 20;
if (item.kind === "cart") {
g.weaponSlots[0] = null;
g.weaponSlots[1] = null;
item.x = x;
item.y = y;
item.dropped = true;
item.stolen = false;
} else if (item.kind === "basket") {
slot.list[slot.listIndex] = null;
item.x = x;
item.y = y;
item.dropped = true;
item.stolen = false;
} else if (isWeaponEntry(item)) {
slot.list[slot.listIndex] = null;
applyItemStatMods(item, -1);
dropWeaponValue(item, g.x, g.y);
} else if (isFoodEntry(item)) {
slot.list[slot.listIndex] = null;
game.floor.push({
kind: "item",
x,
y,
item,
price: item.price,
discounted: false,
paid: true,
dropped: true,
phase: 0,
});
}
const activeSlots = inventorySlots().length;
if (g.selectedSlot >= activeSlots) g.selectedSlot = INVENTORY_SIZES.weaponSlots;
}