import { DAY_LENGTH, START_MONEY, MAX_HP, VIEW_W, VIEW_H, INVENTORY_SIZES } from "./config.js";
import { buildWorld, stockStore } from "./world.js";
import { buildTownWorld, pickDeliveryHouse, TOWN_DURATION } from "./town.js";
import { generateOrderList } from "./orderGeneration.js";
import { createShopPools } from "./shop.js";
import { floatText, resetFx } from "./fx.js";
import { game } from "./runtimeState.js";

export { game };

export function say(text, secs = 1.6) {
  game.msg = { text, t: secs };
}

export function setTv(mood, secs = 1.2) {
  game.tv.mood = mood;
  game.tv.t = secs;
  game.tv.bounce = 1;
}

export function addStyle(points, label, x, y, options = {}) {
  // Town Delivery enemies are not a Style source. Keep all delivery-phase
  // combat feedback cosmetic so kills, combos, and multikills score no Style.
  if (game.phase === "town" && !options.allowTown) return;
  game.style = (game.style || 0) + points;
  game.stylePulse = 1;
  game.styleFeed ||= [];
  game.styleFeed.unshift({ label: String(label || "STYLE"), points, time: 4.2 });
  game.styleFeed = game.styleFeed.slice(0, 4);
  const text = (label ? label + " " : "") + (points > 0 ? "+" : "") + points;
  floatText(x, y, text, points > 0 ? "#ffe14a" : "#ff6b6b", 20);
}

function makeCarrier(kind, x, y) {
  return {
    kind,
    x,
    y,
    items: Array(kind === "cart" ? INVENTORY_SIZES.cartSlots : INVENTORY_SIZES.basketSlots).fill(null),
    dropped: true,
    stolen: false,
    phase: Math.random() * 6,
  };
}

function makeOrderCarriers(world) {
  const returnStations = world.props.filter(prop => prop.type === "cartreturn");
  const cartStation = returnStations[0] || { x: 330, y: 1400 };
  const basketStation = returnStations[1] || cartStation;
  const cart = makeCarrier("cart", cartStation.x - 42, cartStation.y - 48);
  const baskets = [
    makeCarrier("basket", basketStation.x - 26, basketStation.y - 48),
    makeCarrier("basket", basketStation.x + 26, basketStation.y - 48),
  ];
  return { cart, baskets };
}

export async function startOrder(orderNumber) {
  // World construction is asynchronous. Keep the simulation stopped until both
  // the world and George have been initialized, so updatePlayer never sees null.
  game.running = false;
  const world = await buildWorld();
  const { required, booleanOrders } = generateOrderList(orderNumber);
  const carriers = makeOrderCarriers(world);
  const oldWeapons = (game.george?.weaponSlots || []).map(item => item?.kind === "weapon" ? item : null);

  game.world = world;
  game.running = false;
  game.paused = false;
  game.phase = "store";
  game.order = orderNumber;
  game.day = orderNumber <= 2 ? 1 : 2;
  game.time = DAY_LENGTH;
  game.townTime = TOWN_DURATION;
  game.overtime = false;
  game.overtimeElapsed = 0;
  game.lungsWater = 0;
  game.orderEnteredOvertime = false;
  game.orderDamageTaken = 0;
  game.townEnemiesSpawned = false;
  game.townEnemySpawnT = 0;
  game.elapsed = game.elapsed || 0;
  game.orderElapsed = 0;
  game.spent = 0;
  game.style = 0;
  game.stylePulse = 0;
  game.combo = 0;
  game.comboT = 0;
  game.hitstop = 0;
  game.nearMissCd = 0;
  game.spawnT = 6;
  game.surges = [false, false];
  game.recent = [];
  game.varietyCooldowns = {};
  game.styleFeed = [];
  game.phaseShieldHits = 1;
  game.playerProjectiles = [];
  game.bees = [];
  game.speedrunBonusAwarded = false;
  game.townPhaseElapsed = 0;
  game.required = required;
  game.booleanOrders = booleanOrders;
  game.stats = { kills: 0, wrong: 0, deals: 0, extraItems: 0 };
  game.enemies = [];
  game.projectiles = [];
  game.playerProjectiles = [];
  game.bees = [];
  game.phaseShieldHits = 1;
  game.churchRamLatched = false;
  game.bagged = [];
  game.currentBags = null;
  game.delivered = false;
  game.town = null;
  game.endRequest = null;
  game.result = null;
  game.msg = { text: "", t: 0 };
  game.floor = stockStore(world, required, booleanOrders);
  game.cart = carriers.cart;
  game.baskets = carriers.baskets;

  if (!game.george) {
    game.george = {
      x: world.start.x, y: world.start.y, r: 14, vx: 0, vy: 0, speed: 0, walk: 0,
      hp: MAX_HP, maxHp: MAX_HP, aim: Math.PI / 2, moveAngle: Math.PI / 2,
      items: Array(INVENTORY_SIZES.grocerySlots).fill(null),
      weaponSlots: [null, null], selectedSlot: 2,
      attackCd: 0, swing: null, invuln: 0, hurtAnim: 0,
      status: { chill: 0, frozen: 0, burn: 0, poison: 0, speedBuff: 0 },
      burnTick: 0, poisonTick: 0, chillHits: 0,
    };
  } else {
    const g = game.george;
    g.x = world.start.x;
    g.y = world.start.y;
    g.vx = 0;
    g.vy = 0;
    g.speed = 0;
    g.items = Array(INVENTORY_SIZES.grocerySlots).fill(null);
    g.weaponSlots = oldWeapons;
    g.selectedSlot = Math.min(g.selectedSlot || 2, INVENTORY_SIZES.weaponSlots + INVENTORY_SIZES.grocerySlots - 1);
    g.status = { chill: 0, frozen: 0, burn: 0, poison: 0, speedBuff: 0 };
    g.maxHp = g.maxHp || MAX_HP;
    g.hp = Math.min(g.maxHp, Math.max(1, g.hp));
  }

  // George is now guaranteed to exist and have a valid attack cooldown.
  game.running = true;

  for (const active of game.activeItems || []) {
    if (active.chargeMode === "storePhase") active.charges = Math.min(active.maxCharges || 1, (active.charges || 0) + 1);
  }

  game.cam = {
    x: Math.max(0, Math.min(game.george.x - VIEW_W / 2, world.width - VIEW_W)),
    y: Math.max(0, Math.min(game.george.y - VIEW_H / 2, world.height - VIEW_H)),
  };
  say(`Day ${game.day} · Order ${game.order}: find everything on the list, then check out`, 3);
}

export function startTownPhase(bags) {
  const town = buildTownWorld();
  const destination = pickDeliveryHouse(town, game.lastDeliveryName);
  game.lastDeliveryName = destination.name;
  town.destination = destination;
  game.town = town;
  game.world = town;
  game.phase = "town";
  game.townPhaseElapsed = 0;
  game.speedrunBonusAwarded = false;
  game.phaseShieldHits = 1;
  game.running = true;
  game.paused = false;
  game.townTime = TOWN_DURATION;
  game.overtime = false;
  game.overtimeElapsed = 0;
  game.lungsWater = 0;
  game.townEnemiesSpawned = false;
  game.townEnemySpawnT = 6;
  game.floor = [];
  game.enemies = [];
  game.projectiles = [];
  game.playerProjectiles = [];
  game.bees = [];
  game.churchRamLatched = false;
  game.combo = 0;
  game.comboT = 0;
  game.target = null;
  game.currentBags = bags;
  game.george.x = town.start.x;
  game.george.y = town.start.y;
  game.george.vx = 0;
  game.george.vy = 0;
  game.george.speed = 0;
  game.cam = {
    x: Math.max(0, Math.min(game.george.x - VIEW_W / 2, town.width - VIEW_W)),
    y: Math.max(0, Math.min(game.george.y - VIEW_H / 2, town.height - VIEW_H)),
  };
  say("Deliver the Bags to " + destination.name, 3);
}

export async function newRun() {
  resetFx();
  Object.assign(game, {
    running: true,
    paused: false,
    runOver: false,
    money: START_MONEY,
    spent: 0,
    style: 0,
    stylePulse: 0,
    combo: 0,
    comboT: 0,
    hitstop: 0,
    nearMissCd: 0,
    elapsed: 0,
    passives: [],
    activeItems: [],
    shopPools: createShopPools(),
    shop: null,
    shopExtraRerolls: 0,
    slopBoosts: 0,
    statMods: {
      moveSpeedMultiplier: 1,
      attackSpeedMultiplier: 1,
      damageMultiplier: 1,
      luck: 0,
      activeSlots: 0,
      critChance: 0.005,
      critChanceBonus: 0,
      critDamageMultiplier: 2,
      critChanceMultiplier: 1,
    },
    auraTimers: {},
    lastDeliveryName: null,
    orderRanks: [],
    churchRamCount: 0,
    churchRamLatched: false,
    smiteReason: null,
    orderEnteredOvertime: false,
    orderDamageTaken: 0,
    tv: { mood: "neutral", t: 0, bounce: 0 },
    cam: { x: 0, y: 0 },
    msg: { text: "", t: 0 },
  });
  game.george = null;
  await startOrder(1);
}
