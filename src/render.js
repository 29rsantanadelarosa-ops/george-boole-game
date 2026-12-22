import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, zones, Weapons } from "./config.js";
import { game } from "./state.js";
import { TOWN_ROAD_TILE } from "./town.js";
import { drawSprite, spriteAspect, images } from "./sprites.js";
import { fx } from "./fx.js";
import { weaponSprite } from "./weaponSprites.js";
import { holdingCart, storedItemCount, getSelectedSlot, isFoodEntry, isWeaponEntry } from "./carry.js";

const FONT = "'Trebuchet MS', 'Comic Sans MS', sans-serif";
let c = null;
let floorCanvas = null;
let floorCanvasKey = "";

// Cache a separate floor for each selected layout. A different layout ID,
// world size, or department-zone arrangement always rebuilds the canvas.
function floorLayer(world) {
  const activeZones = world?.zones?.length ? world.zones : Object.values(zones);
  const key = [world?.layoutId || "default", world?.width || WORLD_W, world?.height || WORLD_H,
    ...activeZones.map(zone => `${zone.name}:${zone.x},${zone.y},${zone.w},${zone.h},${zone.color}`)].join("|");
  if (floorCanvas && floorCanvasKey === key) return floorCanvas;
  floorCanvasKey = key;
  floorCanvas = document.createElement("canvas");
  floorCanvas.width = world?.width || WORLD_W;
  floorCanvas.height = world?.height || WORLD_H;
  const f = floorCanvas.getContext("2d");
  for (let y = 0; y < floorCanvas.height; y += 50) {
    for (let x = 0; x < floorCanvas.width; x += 50) {
      f.fillStyle = (x + y) % 100 === 0 ? "#efe9d9" : "#e5decb";
      f.fillRect(x, y, 50, 50);
    }
  }
  f.globalAlpha = 0.5;
  for (const zone of activeZones) {
    f.fillStyle = zone.color || "rgba(255,255,255,0.12)";
    f.fillRect(zone.x, zone.y, zone.w, zone.h);
  }
  f.globalAlpha = 1;
  f.fillStyle = "#3a3347";
  f.fillRect(0, 0, floorCanvas.width, 8);
  return floorCanvas;
}

function shadow(x, y, rx) {
  c.fillStyle = "rgba(0,0,0,0.22)";
  c.beginPath();
  c.ellipse(x, y, rx, rx * 0.35, 0, 0, Math.PI * 2);
  c.fill();
}

function label(text, x, y, size, fill, align = "center") {
  c.font = "bold " + size + "px " + FONT;
  c.textAlign = align;
  c.lineWidth = size / 4;
  c.lineJoin = "round";
  c.strokeStyle = "#000";
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

function inView(o) {
  const cam = game.cam;
  return o.x > cam.x - 180 && o.x < cam.x + VIEW_W + 180 && o.y > cam.y - 40 && o.y < cam.y + VIEW_H + 260;
}

export function render(ctx) {
  c = ctx;
  const cam = game.cam;
  const cx = Math.round(cam.x);
  const cy = Math.round(cam.y);
  c.fillStyle = game.phase === "town" ? "#79a86b" : "#2b2634";
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  c.save();
  if (fx.shake > 0) c.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  if (game.phase === "town") {
    c.translate(-cx, -cy);
    drawTownFloor();
    drawTownThings();
    drawRings();
    drawTownEnemies();
    drawGeorge();
    drawFx();
    drawPrompt();
  } else {
    c.drawImage(floorLayer(game.world), cx, cy, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    c.translate(-cx, -cy);
    drawFloorMarks();
    drawRings();
    drawThings();
    drawFx();
    drawPrompt();
  }
  c.restore();
  if (game.overtime) drawOvertimeRain(ctx);
}

function drawOvertimeRain(ctx) {
  const rain = images["ui/rain"];
  if (!rain) return;
  const tileSize = 128;
  const drift = (game.elapsed * 86) % tileSize;
  ctx.save();
  ctx.globalAlpha = 0.64;
  for (let y = -tileSize; y < VIEW_H + tileSize; y += tileSize) {
    for (let x = -tileSize; x < VIEW_W + tileSize; x += tileSize) {
      ctx.drawImage(rain, x + drift, y + drift * 0.34, tileSize, tileSize);
    }
  }
  ctx.restore();
}

function drawTownFloor() {
  const cam = game.cam;
  const tileSize = TOWN_ROAD_TILE;
  const startX = Math.floor(cam.x / tileSize) * tileSize;
  const startY = Math.floor(cam.y / tileSize) * tileSize;

  for (let y = startY; y < cam.y + VIEW_H + tileSize; y += tileSize) {
    for (let x = startX; x < cam.x + VIEW_W + tileSize; x += tileSize) {
      drawSprite(c, "town/grass_tile", x + tileSize / 2, y + tileSize / 2, { w: tileSize, ay: 0.5 });
    }
  }

  for (const ground of game.town?.grounds || []) {
    if (ground.x + ground.w < cam.x || ground.x > cam.x + VIEW_W || ground.y + ground.h < cam.y || ground.y > cam.y + VIEW_H) continue;
    c.save();
    c.fillStyle = ground.color || "rgba(120,110,80,0.35)";
    c.fillRect(ground.x, ground.y, ground.w, ground.h);
    c.strokeStyle = ground.border || "rgba(255,255,255,0.45)";
    c.lineWidth = 8;
    c.strokeRect(ground.x, ground.y, ground.w, ground.h);
    if (ground.name) label(ground.name, ground.x + ground.w / 2, ground.y + 34, 17, "#fff6dc");
    c.restore();
  }

  for (const road of game.town?.roads || []) {
    if (!inView(road)) continue;
    if (road.kind === "corner") {
      drawSprite(c, road.sprite, road.x, road.y, { w: tileSize, ay: 0.5 });
    } else if (road.kind === "intersection") {
      drawSprite(c, "town/road_horizontal", road.x, road.y, { w: tileSize, ay: 0.5 });
      drawSprite(c, "town/road_vertical", road.x, road.y, { w: tileSize, ay: 0.5 });
    } else {
      const sprite = road.orientation === "horizontal" ? "town/road_horizontal" : "town/road_vertical";
      drawSprite(c, sprite, road.x, road.y, { w: tileSize, ay: 0.5 });
    }
  }
}

function drawTownThings() {
  const town = game.town;
  for (const place of town?.landmarks || []) {
    if (!inView(place)) continue;
    drawSprite(c, place.sprite, place.x, place.y, { w: place.w, ay: 0.5 });
    label(place.name, place.x, place.y - place.h / 2 - 10, 18, "#fff6dc");
  }

  for (const house of town?.houses || []) {
    if (!inView(house)) continue;
    const target = house === town.destination;
    if (target) {
      drawSprite(c, "ui/town_target_ring", house.x, house.y, { w: house.w + 100, ay: 0.5, alpha: 0.92 });
    }
    drawSprite(c, house.sprite, house.x, house.y, { w: house.w, ay: 0.5 });
    label(house.name, house.x, house.y - house.h / 2 - 10, 15, target ? "#fff477" : "#fff6dc");
  }
}

function drawTownEnemies() {
  const enemies = (game.enemies || []).filter(enemy => enemy.townEnemy).sort((a, b) => a.y - b.y);
  for (const enemy of enemies) drawEnemy(enemy);
}

function drawFloorMarks() {
  for (const hz of game.world.hazards) {
    if (inView(hz)) drawSprite(c, hz.kind === "ice" ? "props/icepuddle" : "props/slime", hz.x, hz.y, { w: hz.r * 2.8, ay: 0.5 });
  }
  for (const d of game.world.decals) drawSprite(c, d.sprite, d.x, d.y, { w: 44, ay: 0.5 });
}

// everything that stands up is drawn from the back of the store to the front
function drawThings() {
  const g = game.george;
  const things = [];
  for (const p of game.world.props) {
    if (inView(p)) things.push({ y: p.y, draw: () => drawSprite(c, p.sprite, p.x, p.y, { w: p.w, alpha: hidesSomeone(p) ? 0.4 : 1 }) });
  }
  for (const f of game.floor) if (inView(f)) things.push({ y: f.y, draw: () => drawFloorThing(f) });
  if (game.cart && game.cart.dropped && !game.cart.stolen) {
    things.push({ y: game.cart.y, draw: () => drawParkedCarrier(game.cart) });
  }
  for (const basket of game.baskets || []) {
    if (basket.dropped && !basket.stolen) {
      things.push({ y: basket.y, draw: () => drawParkedCarrier(basket) });
    }
  }
  for (const projectile of game.projectiles || []) {
    things.push({
      y: projectile.y,
      draw: () => {
        shadow(projectile.x, projectile.y + 4, 8);
        drawSprite(c, "enemies/chemical_projectile", projectile.x, projectile.y, {
          h: 25,
          rot: projectile.angle || 0,
        });
      },
    });
  }
  for (const e of game.enemies) things.push({ y: e.y, draw: () => drawEnemy(e) });
  things.push({ y: g.y, draw: drawGeorge });
  things.sort((a, b) => a.y - b.y);
  for (const t of things) t.draw();
  drawPlayerProjectiles();
}

function drawPlayerProjectiles() {
  for (const projectile of game.playerProjectiles || []) {
    if (projectile.kind === "laser") {
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, projectile.life / Math.max(0.01, projectile.maxLife || 0.16)));
      c.strokeStyle = "#a9f4ff";
      c.shadowColor = "#63dfff";
      c.shadowBlur = 18;
      c.lineWidth = 17;
      c.beginPath(); c.moveTo(projectile.x, projectile.y); c.lineTo(projectile.endX, projectile.endY); c.stroke();
      c.strokeStyle = "#ffffff"; c.shadowBlur = 5; c.lineWidth = 5; c.stroke();
      c.restore();
    } else {
      const sprite = projectile.kind === "beenade" ? "shop_items/beenade" : "shop_items/firecrackers";
      drawSprite(c, sprite, projectile.x, projectile.y, { h: projectile.kind === "beenade" ? 24 : 20, rot: projectile.angle || 0 });
    }
  }
  for (const bee of game.bees || []) {
    const bob = Math.sin(game.elapsed * 22 + (bee.seed || 0)) * 3;
    drawSprite(c, "shop_items/beeswarm", bee.x, bee.y + bob, { h: 20, ay: 0.5 });
  }
}

// a tall prop turns see-through when george or an enemy is standing behind it
function hidesSomeone(p) {
  const top = p.y - p.w / spriteAspect(p.sprite);
  const covers = o => o.y < p.y && o.y > top && Math.abs(o.x - p.x) < p.w / 2 + 12;
  return covers(game.george) || game.enemies.some(covers);
}

function ring(x, y) {
  c.strokeStyle = "rgba(255,255,255,0.9)";
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(x, y, 20 + Math.sin(game.elapsed * 8) * 2, 8, 0, 0, Math.PI * 2);
  c.stroke();
}

function drawFloorThing(f) {
  const lift = Math.sin(game.elapsed * 3 + f.phase) * 2;
  const isTarget = game.target && game.target.ref === f;
  shadow(f.x, f.y + 2, 13);
  if (isTarget) ring(f.x, f.y + 2);
  const grow = isTarget ? 1.15 : 1;

  if (f.kind === "item") {
    drawSprite(c, "items/" + f.item.id, f.x, f.y - 4 + lift, { h: 38 * grow });
    if (f.paid) return;
    c.fillStyle = "#fff";
    c.strokeStyle = "#000";
    c.lineWidth = 2;
    c.fillRect(f.x - 15, f.y + 6, 30, 15);
    c.strokeRect(f.x - 15, f.y + 6, 30, 15);
    label("$" + f.price, f.x, f.y + 18, 12, f.discounted ? "#ff5a4a" : "#ffffff");
    if (f.discounted) drawSprite(c, "items/tag", f.x + 16, f.y - 22 + lift, { h: 20 });
  } else if (f.kind === "weapon") {
    drawSprite(c, weaponSprite(f.id), f.x, f.y - 2 + lift, { h: 42 * grow, rot: -0.3 });
  } else {
    drawSprite(c, "tools/potion_red", f.x, f.y - 2 + lift, { h: 32 * grow });
  }
}

function drawParkedCarrier(carrier) {
  const isTarget = game.target && game.target.ref === carrier;
  shadow(carrier.x, carrier.y + 2, carrier.kind === "cart" ? 28 : 17);
  if (isTarget) ring(carrier.x, carrier.y + 2);

  if (carrier.kind === "cart") {
    const sprite = storedItemCount(carrier) ? "tools/cart_right" : "tools/cart_left";
    drawSprite(c, sprite, carrier.x, carrier.y + 4, { h: 58 });
  } else {
    const sprite = storedItemCount(carrier) ? "tools/basket_full" : "tools/basket_empty";
    drawSprite(c, sprite, carrier.x, carrier.y + 2, { h: 34 });
  }
}

function enemyKey(e) {
  if (e.element === "chemical" && e.kind === "split1") return "enemies/chemical_regular_split1";
  if (e.element === "chemical" && e.kind === "split2") return "enemies/chemical_regular_split2";
  const own = "enemies/" + e.element + "_" + e.kind;
  return images[own] ? own : "enemies/" + e.element + "_regular";
}

function drawEnemy(e) {
  const g = game.george;
  shadow(e.x, e.y + 2, 18);

  // a cart shopper shows the lane it is about to charge down
  if (e.state === "windup" && e.kind === "cart") {
    c.save();
    c.translate(e.x, e.y);
    c.rotate(e.lockAng);
    c.fillStyle = "rgba(230,40,40,0.2)";
    c.fillRect(0, -16, 340, 32);
    c.restore();
  }

  const o = {
  h: e.kind === "cart" ? 74 : e.element === "chemical" && e.kind === "split2" ? 33 : 66,
  flip: g.x < e.x
};
  const hop = e.state === "windup" || e.stun > 0 ? 0 : Math.abs(Math.sin(game.elapsed * 9 + e.seed)) * 3;
  if (e.flash > 0) {
    o.tint = "#ffffff";
    o.strength = 0.85;
  } else if (e.slow > 0) {
    o.tint = "#7ec8ff";
    o.strength = 0.4;
  }
  let x = e.x;
  if (e.state === "windup") {
    // crouching and shaking before the hit
    o.sx = 1.08;
    o.sy = 0.9;
    x += Math.sin(game.elapsed * 60) * 1.5;
  }
  if (e.stun > 0) o.rot = Math.sin(game.elapsed * 30) * 0.08;
  const enemySprite = e.element === "chemical" && e.kind === "split1" && e.state === "windup"
    ? "enemies/chemical_regular_split1_attack"
    : enemyKey(e);
  drawSprite(c, enemySprite, x, e.y + 4 - hop, o);

  if (e.state === "windup" && e.kind !== "split1") {
    drawSprite(c, "ui/fx_impact", e.x, e.y - 86, { h: 34 + Math.sin(game.elapsed * 20) * 3, ay: 0.5 });
    label("!", e.x, e.y - 78, 22, "#e01010");
  }
  if (e.hp < e.maxHp) {
    c.fillStyle = "#000";
    c.fillRect(e.x - 19, e.y - 82, 38, 7);
    c.fillStyle = "#e84040";
    c.fillRect(e.x - 17, e.y - 80, 34 * (e.hp / e.maxHp), 3);
  }
}

function georgeSprite(g) {
  const facingAngle = holdingCart() ? (g.moveAngle ?? g.aim) : g.aim;
  const cos = Math.cos(facingAngle);
  const sin = Math.sin(facingAngle);
if (g.hurtAnim > 0) return { key: "chars/george_hurt", flip: cos < 0 };
if (g.swing) return { key: "chars/george_attack", flip: cos < 0 };
if (Math.abs(cos) > Math.abs(sin) * 1.1) return { key: cos < 0 ? "chars/george_left" : "chars/george_right", flip: false };
if (sin < 0) return { key: "chars/george_back", flip: false };
if (g.speed > 30) return { key: Math.floor(g.walk) % 2 ? "chars/george_walk1" : "chars/george_walk2", flip: false };
return { key: "chars/george_front", flip: false };
}
// What George holds is drawn behind him when he faces up, in front otherwise.
function drawGear(g, behind) {
const gearAngle = holdingCart() ? (g.moveAngle ?? g.aim) : g.aim;
if (Math.sin(gearAngle) < -0.35 !== behind) return;
const cos = Math.cos(gearAngle);
const sin = Math.sin(gearAngle);
if (holdingCart()) {
const directions = [
"right", "down_right", "down", "down_left",
"left", "up_left", "up", "up_right",
];
const direction = directions[Math.round(gearAngle / (Math.PI / 4) + 8) % 8];
const sprite = "tools/cart_" + direction;
drawSprite(c, sprite, g.x + cos * 32, g.y + sin * 16 + 4, { h: 58 });
return;
}
for (let i = 0; i < g.weaponSlots.length; i++) {
const held = g.weaponSlots[i];
const side = i === 0 ? -1 : 1;
if (held && held.kind === "basket") {
const reach = 18;
const sprite = storedItemCount(held) ? "tools/basket_full" : "tools/basket_empty";
drawSprite(c, sprite, g.x + side * reach + cos * 7, g.y - 12 + sin * reach * 0.35, {
h: 35,
ay: 0.5,
rot: 0,
});
} else if (isWeaponEntry(held)) {
if (g.swing && g.swing.id === held.id && g.swing.weaponSlotIndex === i) {
drawSprite(c, weaponSprite(held.id), g.x + cos * 30 + side * 5, g.y - 28 + sin * 16, {
h: 40,
ay: 0.5,
rot: (g.swing.t / g.swing.dur) * 1.6 * side - 0.6 * side,
});
} else {
drawSprite(c, weaponSprite(held.id), g.x + side * 18, g.y - 24, {
h: 36,
ay: 0.5,
rot: 0.3 * side,
});
}
}
}
}
function drawGeorge() {
const g = game.george;
shadow(g.x, g.y + 2, 18);
const s = georgeSprite(g);
const o = { h: 76, flip: s.flip };
if (g.status.frozen > 0) {
o.tint = "#8fd4ff";
o.strength = 0.5;
} else if (g.status.chill > 0) {
o.tint = "#8fd4ff";
o.strength = 0.25;
}
if (g.invuln > 0 && Math.floor(g.invuln * 14) % 2 === 0) o.alpha = 0.5;
const bob = g.speed > 30 && g.status.frozen <= 0 ? Math.abs(Math.sin(g.walk * Math.PI)) * 3 : 0;
drawGear(g, true);
drawSprite(c, s.key, g.x, g.y + 5 - bob, o);
drawGear(g, false);
if (g.status.frozen > 0) drawSprite(c, "ui/fx_ice", g.x, g.y - 34, { h: 72, ay: 0.5, alpha: 0.85 });
if (g.status.burn > 0) drawSprite(c, "ui/fx_fire", g.x + 10, g.y - 22 + Math.sin(game.elapsed * 14) * 2, { h: 34 });
if (g.status.poison > 0) drawSprite(c, "ui/fx_poison", g.x, g.y - 70, { h: 30, ay: 0.5, alpha: 0.85 });
}
function drawRings() {
for (const r of fx.rings || []) {
const alpha = Math.max(0, r.life / r.max);
c.save();
c.beginPath();
c.ellipse(r.x, r.y, r.r, r.r * 0.55, 0, 0, Math.PI * 2);
// Outer red glow
c.strokeStyle = r.color;
c.globalAlpha = alpha * 0.45;
c.lineWidth = r.lineWidth * 2.2 * alpha;
c.stroke();
// Bright inner core
c.strokeStyle = r.glowColor;
c.globalAlpha = alpha * 0.95;
c.lineWidth = Math.max(1.5, r.lineWidth * alpha);
c.stroke();
c.restore();
}
}
function drawFx() {
for (const p of fx.parts) {
const t = p.life / p.max;
if (p.flat) drawSprite(c, p.key, p.x, p.y, { h: p.size, alpha: Math.min(1, t * 2) });
else drawSprite(c, p.key, p.x, p.y, { h: p.size * (1.2 - 0.3 * t), ay: 0.5, rot: p.rot, alpha: Math.min(1, t * 2.5) });
}
for (const t of fx.texts) {
c.globalAlpha = Math.min(1, t.life * 2);
label(t.text, t.x, t.y, t.size, t.color);
c.globalAlpha = 1;
}
}
function drawPrompt() {
const target = game.target;
if (!target) return;
const ref = target.ref;
const selected = getSelectedSlot();
const selectedItem = selected?.item || null;
let text = "";
let color = "#ffffff";
let y = ref.y - 62;
const extraLines = [];
if (target.kind === "delivery") {
text = "E  DELIVER BAGS";
color = "#ffe14a";
y = ref.y - 125;
extraLines.push("Destination: " + ref.name);
extraLines.push("Deliver the order here");
} else if (target.kind === "item") {
const item = ref.item;
text = "E  " + (item.displayName || item.name.replace(/ /g, "_")) +
(ref.paid ? "" : "  $" + ref.price);
extraLines.push("Temperature: " + (item.temperature || "unknown"));
if (item.spoiled) extraLines.push("Condition: Spoiled");
else if (item.melted) extraLines.push("Condition: Melted");
else if (item.softened) extraLines.push("Condition: Softened");
else extraLines.push("Condition: Fresh");
if (item.wet) extraLines.push("Wet");
if (item.toxic) extraLines.push("TOXIC");
if (item.toxic) color = "#baff65";
else if (item.spoiled) color = "#ff7777";
else if (!ref.paid && ref.price > game.money) color = "#ff7b7b";
} else if (target.kind === "weapon") {
text = "E  " + (Weapons.get(ref.id)?.name || ref.id);
} else if (target.kind === "potion") {
text = "E  heal";
} else if (target.kind === "cart" || target.kind === "basket") {
const name = target.kind === "cart" ? "cart" : "basket";
if (selectedItem && selectedItem !== ref) {
text = target.kind === "cart" || isFoodEntry(selectedItem)
? "E  store selected item in " + name
: "E  " + name + " only holds groceries";
} else {
text = "E  take " + name;
}
extraLines.push("Stored: " + storedItemCount(ref) + "/" + (target.kind === "cart" ? 6 : 3));
} else {
text = isFoodEntry(selectedItem) ? "E  bag selected item" : "select a grocery item to bag";
color = isFoodEntry(selectedItem) ? "#7dff7d" : "#bbbbbb";
y = ref.y - 120;
}
const lineHeight = 18;
const totalHeight = 24 + extraLines.length * lineHeight;
c.font = "bold 14px " + FONT;
let w = c.measureText(text).width + 16;
for (const line of extraLines) {
c.font = "12px " + FONT;
w = Math.max(w, c.measureText(line).width + 16);
}
c.fillStyle = "rgba(20,16,30,0.9)";
c.strokeStyle = "#000";
c.lineWidth = 2;
c.fillRect(ref.x - w / 2, y - 16, w, totalHeight);
c.strokeRect(ref.x - w / 2, y - 16, w, totalHeight);
label(text, ref.x, y + 2, 14, color);
for (let i = 0; i < extraLines.length; i++) {
label(extraLines[i], ref.x, y + 21 + i * lineHeight, 12, "#ffffff");
}
}