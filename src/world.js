import { WORLD_W, WORLD_H, propTypes, zones as defaultZones, groceries, foodRules, Weapons } from "./config.js";
import { game } from "./state.js";
import { rand, clamp, shuffle } from "./helpers.js";
import { createFoodInstance } from "./food.js";
import { booleanStockRequirements, createSubtypeItem } from "./booleanOrders.js";
import { getSalesDiscount } from "./tagSystem.js";

let layoutCatalogPromise = null;

async function loadLayoutCatalog() {
  if (!layoutCatalogPromise) {
    layoutCatalogPromise = fetch("./layouts.json", { cache: "no-cache" }).then(response => {
      if (!response.ok) throw new Error(`Unable to load layouts.json (${response.status})`);
      return response.json();
    }).catch(error => {
      layoutCatalogPromise = null;
      throw error;
    });
  }
  return layoutCatalogPromise;
}

export function zoneAt(x, y, world = game.world) {
  const activeZones = world?.zones?.length ? world.zones : Object.values(defaultZones);
  for (const zone of activeZones) {
    if (x >= zone.x && x < zone.x + zone.w && y >= zone.y && y < zone.y + zone.h) return zone;
  }
  return null;
}

export function blocked(world, x, y, r) {
  const width = world.width || WORLD_W;
  const height = world.height || WORLD_H;
  if (x - r < 0 || x + r > width || y - r < 0 || y + r > height) return true;
  for (const prop of world.props || []) {
    const solid = prop.solid;
    if (!solid) continue;
    const nearestX = clamp(x, solid.x0, solid.x1);
    const nearestY = clamp(y, solid.y0, solid.y1);
    if ((x - nearestX) ** 2 + (y - nearestY) ** 2 < r * r) return true;
  }
  return false;
}

export function moveBody(world, object, dx, dy) {
  let bumped = false;
  if (!blocked(world, object.x + dx, object.y, object.r)) object.x += dx;
  else { bumped = true; if ("vx" in object) object.vx = 0; }
  if (!blocked(world, object.x, object.y + dy, object.r)) object.y += dy;
  else { bumped = true; if ("vy" in object) object.vy = 0; }
  return bumped;
}

export function openSpot(world, area) {
  const a = area || { x: 0, y: 0, w: world.width || WORLD_W, h: world.height || WORLD_H };
  const minX = Math.max(12, a.x + 30);
  const maxX = Math.min((world.width || WORLD_W) - 12, a.x + a.w - 30);
  const minY = Math.max(12, a.y + 30);
  const maxY = Math.min((world.height || WORLD_H) - 12, a.y + a.h - 30);
  for (let i = 0; i < 240; i++) {
    const x = minX + Math.random() * Math.max(1, maxX - minX);
    const y = minY + Math.random() * Math.max(1, maxY - minY);
    if (!blocked(world, x, y, 18) && Math.hypot(x - world.start.x, y - world.start.y) > 160) return { x, y };
  }
  return { x: clamp(world.start.x + 90, 20, (world.width || WORLD_W) - 20), y: clamp(world.start.y, 20, (world.height || WORLD_H) - 20) };
}

function propFromLayout(entry) {
  const fallback = propTypes[entry.type] || {};
  const x = Number(entry.x) || 0;
  const y = Number(entry.y) || 0;
  const width = Number(entry.w) > 0 ? Number(entry.w) : (fallback.w || 90);
  const solidW = Number(entry.solidW) > 0 ? Number(entry.solidW) : (fallback.sw || Math.min(width * 0.8, 100));
  const solidH = Number(entry.solidH) > 0 ? Number(entry.solidH) : (fallback.sh || 32);
  const offsetX = Number(entry.solidOffsetX) || 0;
  const offsetY = Number(entry.solidOffsetY) || 0;
  const solidX = x + offsetX;
  const solidY = y + offsetY;
  return {
    id: entry.id,
    type: entry.type,
    name: entry.name || entry.type,
    dept: entry.dept || null,
    x, y,
    sprite: entry.sprite || fallback.sprite || `props/${entry.type}`,
    w: width,
    h: Number(entry.h) || 0,
    solid: { x0: solidX - solidW / 2, x1: solidX + solidW / 2, y0: solidY - solidH, y1: solidY },
  };
}

function convertLayout(layout) {
  const world = {
    layoutId: layout.id,
    layoutName: layout.name,
    width: Number(layout.width) || WORLD_W,
    height: Number(layout.height) || WORLD_H,
    zones: (layout.zones || []).map(zone => ({
      id: zone.id, name: zone.name, x: Number(zone.x), y: Number(zone.y),
      w: Number(zone.w), h: Number(zone.h), element: zone.element, color: zone.color,
    })),
    props: (layout.props || []).map(propFromLayout),
    hazards: (layout.hazards || []).map(hazard => ({ ...hazard })),
    decals: [],
    start: { x: Number(layout.start?.x) || 250, y: Number(layout.start?.y) || 880 },
  };
  world.props.sort((a, b) => a.y - b.y);
  return world;
}


const deptProps = {
  aisle: ["shelf"],
  fridge: ["fridge"],
  freezer: ["freezer", "fridge"],
  bakery: ["bakery", "oven"],
  snacks: ["candystand"],
  cleaning: ["cleaning"],
};

// Put stock in the open space in front of a fixture. Each candidate is tested
// against the active layout's hitboxes and previously placed stock.
function frontSpot(world, prop, floor) {
  const half = Math.max(42, (prop.w || 100) * 0.34);
  const candidates = [
    { x: prop.x, y: prop.y + (prop.h || 0) / 2 + 58 },
    { x: prop.x, y: prop.y - (prop.h || 0) / 2 - 58 },
    { x: prop.x - half - 24, y: prop.y },
    { x: prop.x + half + 24, y: prop.y },
    { x: prop.x - half - 24, y: prop.y + 26 },
    { x: prop.x + half + 24, y: prop.y + 26 },
  ];
  for (const point of candidates) {
    if (blocked(world, point.x, point.y, 18)) continue;
    if ((floor || []).some(item => Math.hypot(item.x - point.x, item.y - point.y) < 48)) continue;
    return point;
  }
  return null;
}

export async function buildWorld() {
  const catalog = await loadLayoutCatalog();
  const candidates = (catalog.layouts || []).filter(layout => ["layout1", "layout2", "layout3"].includes(layout.name));
  if (candidates.length !== 3) throw new Error("layouts.json must contain layout1, layout2, and layout3.");
  const selected = candidates[Math.floor(Math.random() * candidates.length)];
  return convertLayout(selected);
}

function makeStoreVariant(base, variant) {
  const rules = foodRules[base.id] || {};

  const item = {
    ...base,
    attributes: { ...(base.attributes || {}) },
  };

  if (variant === "exact") return item;

  if (rules.weight && item.weight !== null) {
    const [min, max] = rules.weight;

    if (variant === "close") {
      item.weight += item.weight + 5 <= max ? 5 : -5;
    } else {
      item.weight = item.weight - min > max - item.weight ? min : max;
    }
  }

  for (const key of Object.keys(item.attributes)) {
    const value = item.attributes[key];

    if (typeof value === "number") {
      if (variant === "close") {
        item.attributes[key] = value === 6 ? value - 1 : value + 1;
      } else {
        item.attributes[key] = value <= 3 ? 6 : 1;
      }
    } else if (variant === "wrong") {
      const alternatives = rules.random ? rules.random() : {};

      if (alternatives[key] !== undefined && alternatives[key] !== value) {
        item.attributes[key] = alternatives[key];
      }
    }
  }

  return item;
}

export function stockStore(world, requiredList, booleanOrders = []) {
  const floor = [];
  const occupiedProps = new Set();

  for (const base of requiredList) {
    if (base.booleanRequirement) continue;
    for (let copy = 0; copy < 2; copy++) {
      let spot = null;
      let chosenProp = null;

      for (const p of shuffle(world.props.filter(p =>
        (p.dept === base.dept || deptProps[base.dept]?.includes(p.type)) &&
        !occupiedProps.has(p)
      ))) {
        spot = frontSpot(world, p, floor);

        if (spot) {
          chosenProp = p;
          break;
        }
      }

      if (!spot) continue;

      occupiedProps.add(chosenProp);

      const saleDiscount = getSalesDiscount("groceryItems");
      const discounted = Math.random() < 0.25 || saleDiscount > 0;

      floor.push({
        kind: "item",
        x: spot.x,
        y: spot.y,
        item: createFoodInstance(
          copy === 0
            ? base
            : groceries.find(item => item.id === base.id) || base
        ),
        discounted,
        paid: false,
        dropped: false,
        price: saleDiscount > 0
          ? Math.max(1, Math.ceil(base.price * (1 - saleDiscount / 100)))
          : discounted
            ? Math.ceil(base.price / 2)
            : base.price,
        phase: Math.random() * 6,
      });
    }
  }

  for (const special of booleanStockRequirements(booleanOrders)) {
    const base = groceries.find(item => item.id === special.id);
    if (!base) continue;

    const dept = base.dept;
    let spot = null;

    for (const prop of shuffle(world.props.filter(p =>
      (p.dept === dept || deptProps[dept]?.includes(p.type)) &&
      !occupiedProps.has(p)
    ))) {
      spot = frontSpot(world, prop, floor);

      if (spot) {
        occupiedProps.add(prop);
        break;
      }
    }

    if (!spot) continue;

    const item = createSubtypeItem(special.id, special.subtype);
    if (!item) continue;
    if (item.id === "apple" && !Number.isFinite(item.weight)) {
      const [min, max] = foodRules.apple.weight;
      item.weight = Math.round(min + Math.random() * (max - min));
      item.displayName = `${item.displayName || "Apple"} ${item.weight}g`;
    }

    const discountPercent = getSalesDiscount("groceryItems");
    const basePrice = base.price;
    const price = Math.max(1, Math.ceil(basePrice * (1 - discountPercent / 100)));

    floor.push({
      kind: "item",
      x: spot.x,
      y: spot.y,
      item,
      discounted: discountPercent > 0,
      paid: false,
      dropped: false,
      price,
      phase: Math.random() * 6,
    });
  }

  const requiredDepts = new Set(requiredList.map(item => item.dept));

  for (const p of shuffle(world.props)) {
    const dept = p.dept || Object.keys(deptProps).find(d => deptProps[d].includes(p.type));

    if (!dept || !requiredDepts.has(dept)) continue;
    if (occupiedProps.has(p)) continue;

    if (Math.random() < 0.60) {
      const sectionFoods = groceries.filter(item => item.dept === dept);

      if (!sectionFoods.length) continue;

      const base = sectionFoods[
        Math.floor(Math.random() * sectionFoods.length)
      ];

      const spot = frontSpot(world, p, floor);
      if (!spot) continue;

      occupiedProps.add(p);

      const saleDiscount = getSalesDiscount("groceryItems");
      const discounted = Math.random() < 0.25 || saleDiscount > 0;

      floor.push({
        kind: "item",
        x: spot.x,
        y: spot.y,
        item: createFoodInstance(base),
        discounted,
        paid: false,
        dropped: false,
        price: saleDiscount > 0
          ? Math.max(1, Math.ceil(base.price * (1 - saleDiscount / 100)))
          : discounted
            ? Math.ceil(base.price / 2)
            : base.price,
        phase: Math.random() * 6,
      });
    }
  }

  for (const id in Weapons.definitions) {
    const area = Weapons.get(id).area;
    const areaZone = area ? world.zones.find(zone => zone.name.toLowerCase() === area || zone.element === area) : null;
    const spot = openSpot(world, areaZone);

    floor.push({
      kind: "weapon",
      x: spot.x,
      y: spot.y,
      id,
      dropped: false,
      phase: Math.random() * 6,
    });
  }

  for (let i = 0; i < 2; i++) {
    const spot = openSpot(world, null);

    floor.push({
      kind: "potion",
      x: spot.x,
      y: spot.y,
      dropped: false,
      phase: Math.random() * 6,
    });
  }

  return floor;
}
