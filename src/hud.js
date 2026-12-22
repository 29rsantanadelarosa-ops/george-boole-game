
import { VIEW_W, VIEW_H, MAX_HP, Weapons } from "./config.js";
import { game } from "./state.js";
import { TOWN_ROAD_TILE } from "./town.js";
import { drawSprite, spriteAspect } from "./sprites.js";
import { haveItem, inventorySlots, storedItemCount, isWeaponEntry, isBagEntry, allCarried } from "./carry.js";
import { evaluateBooleanOrder } from "./booleanOrders.js";
import { keys, scrollVisible } from "./input.js";
import { weaponSprite } from "./weaponSprites.js";

const FONT = "'Trebuchet MS', 'Comic Sans MS', sans-serif";
const TOWN_MINIMAP_ROAD_HALF = TOWN_ROAD_TILE / 2;

function label(ctx, text, x, y, size, fill, align = "center") {
  ctx.font = "bold " + size + "px " + FONT;
  ctx.textAlign = align;
  ctx.lineWidth = size / 4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

// The store scroll also shows any Boolean operator requirements for this order.
function drawList(ctx) {
  const w = 320;
  const h = 290;
  ctx.globalAlpha = keys["tab"] ? 1 : (scrollVisible.value ? 0.45 : 0);
  drawSprite(ctx, "ui/scroll", 10 + w / 2, 10 + h, { w, sy: h / (w / spriteAspect("ui/scroll")) });
  const left = 55 + w * 0.14;
  const carriedAndBagged = [...allCarried(), ...(game.bagged || [])];
  const entries = game.required.map(item => ({
    text: item.booleanRequirement
      ? item.booleanRequirement.label
      : (item.displayName || item.name).replace(/ /g, "_"),
    done: item.booleanRequirement
      ? evaluateBooleanOrder(item.booleanRequirement, carriedAndBagged)
      : haveItem(item.id),
  }));
  const step = (h * 0.55) / Math.max(1, entries.length);
  const size = Math.max(8, Math.min(12, 15 - Math.max(0, entries.length - 5) * 0.7));
  ctx.textAlign = "left";
  ctx.font = "bold " + size + "px Consolas, 'Courier New', monospace";
  entries.forEach((entry, i) => {
    const y = 35 + h * 0.2 + step * (i + 0.75);
    const text = entry.text + " = ";
    ctx.fillStyle = "#3a2a14";
    ctx.fillText(text, left, y);
    ctx.fillStyle = entry.done ? "#17801a" : "#d11b1b";
    ctx.fillText(entry.done ? "True" : "False", left + ctx.measureText(text).width, y);
  });
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx) {
  const x = 12, y = 12, w = 194, h = 158;
  const town = game.town;
  ctx.fillStyle = "rgba(20,16,30,0.82)";
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 3;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#7da96c";
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  const townWidth = town?.width || 4200;
  const townHeight = town?.height || 3600;
  const px = value => x + 6 + value / townWidth * (w - 12);
  const py = value => y + 6 + value / townHeight * (h - 12);
  // Draw connected tile edges so road corners and junctions match the town grid.
  ctx.strokeStyle = "#c7b99d";
  ctx.lineWidth = 3;
  for (const road of town?.roads || []) {
    const directions = road.connections || [];
    ctx.beginPath();
    for (const direction of directions) {
      const dx = direction === "left" ? -TOWN_MINIMAP_ROAD_HALF : direction === "right" ? TOWN_MINIMAP_ROAD_HALF : 0;
      const dy = direction === "up" ? -TOWN_MINIMAP_ROAD_HALF : direction === "down" ? TOWN_MINIMAP_ROAD_HALF : 0;
      ctx.moveTo(px(road.x), py(road.y));
      ctx.lineTo(px(road.x + dx), py(road.y + dy));
    }
    ctx.stroke();
  }
  for (const place of town?.landmarks || []) {
    ctx.fillStyle = place.type === "store" ? "#e7aa43" : place.type === "lab" ? "#66c9d1" : place.type === "church" ? "#eee4c8" : "#53b8d2";
    ctx.fillRect(px(place.x) - 3, py(place.y) - 3, 7, 7);
  }
  for (const house of town?.houses || []) {
    ctx.fillStyle = house === town.destination ? "#ffdb37" : "#a66f51";
    ctx.fillRect(px(house.x) - 2.5, py(house.y) - 2.5, 5, 5);
  }
  const playerX = px(game.george.x);
  const playerY = py(game.george.y);
  const targetX = px(town?.destination?.x || 0);
  const targetY = py(town?.destination?.y || 0);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playerX, playerY);
  ctx.lineTo(targetX, targetY);
  ctx.stroke();
  ctx.fillStyle = "#e53935";
  ctx.beginPath();
  ctx.arc(playerX, playerY, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffeb3b";
  ctx.beginPath();
  ctx.moveTo(targetX, targetY - 6);
  ctx.lineTo(targetX + 6, targetY + 5);
  ctx.lineTo(targetX - 6, targetY + 5);
  ctx.closePath();
  ctx.fill();
  label(ctx, "TOWN · " + (town?.destination?.name || "DELIVERY"), x + w / 2, y + h + 18, 11, "#fff6dc");
}

// The TV reacts to what just happened; health sits under it.
function drawTv(ctx) {
  const tv = game.tv;
  const g = game.george;
  let mood = tv.mood;
  if (g.status.burn > 0) mood = "onfire";
  else if (g.status.poison > 0) mood = "sick";
  else if (g.hp <= 30) mood = "lowhp";
  const pop = 1 + tv.bounce * 0.12;
  drawSprite(ctx, "ui/tv_" + mood, VIEW_W - 80, 120, { h: 135 * pop });
  const hp = game.george.hp;
  const maxHp = Math.max(1, g.maxHp || MAX_HP);
  for (let i = 0; i < 5; i++) {
    const x = VIEW_W - 76 - 56 + i * 28;
    drawSprite(ctx, "ui/heart_empty", x, 145, { h: 30 });
    const frac = Math.max(0, Math.min(1, (hp - i * (maxHp / 5)) / (maxHp / 5)));
    if (frac <= 0) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 14, 120, 28 * frac, 50);
    ctx.clip();
    drawSprite(ctx, "ui/heart", x, 145, { h: 30 });
    ctx.restore();
  }
}

function drawTimer(ctx) {
  if (game.overtime) {
    label(ctx, "OVERTIME", VIEW_W / 2, 40, 32 + Math.sin(game.elapsed * 5) * 1.5, "#b9e8ff");
  } else {
    const timerValue = game.phase === "town" ? game.townTime : game.time;
    const seconds = Math.max(0, Math.ceil(timerValue || 0));
    const low = seconds <= 15;
    const text = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    label(ctx, text, VIEW_W / 2, 40, low ? 34 + Math.sin(game.elapsed * 10) * 2 : 32, low ? "#ff6b6b" : "#fff6dc");
  }
  drawSprite(ctx, "items/coin", VIEW_W / 2 - 34, 72, { h: 26 });
  label(ctx, "$" + game.money, VIEW_W / 2 - 14, 66, 22, "#ffe14a", "left");
}

function drawLungsMeter(ctx) {
  if (!game.overtime) return;
  const cx = VIEW_W / 2;
  const cy = 137;
  const fill = Math.max(0, Math.min(1, game.lungsWater || 0));
  const left = cx - 32;
  const right = cx + 32;
  const top = cy - 25;
  const bottom = cy + 29;
  const waterY = bottom - (bottom - top) * fill;

  // Clip the water to the two lung lobes; the lungs PNG supplies the pixel-art frame.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 3, top + 8);
  ctx.bezierCurveTo(cx - 18, top - 2, left, top + 4, left + 1, cy + 13);
  ctx.bezierCurveTo(left + 2, bottom + 4, cx - 13, bottom + 3, cx - 4, cy + 16);
  ctx.closePath();
  ctx.moveTo(cx + 3, top + 8);
  ctx.bezierCurveTo(cx + 18, top - 2, right, top + 4, right - 1, cy + 13);
  ctx.bezierCurveTo(right - 2, bottom + 4, cx + 13, bottom + 3, cx + 4, cy + 16);
  ctx.closePath();
  ctx.clip();
  const water = ctx.createLinearGradient(0, waterY, 0, bottom);
  water.addColorStop(0, "rgba(105,205,255,0.92)");
  water.addColorStop(1, "rgba(25,105,210,0.98)");
  ctx.fillStyle = water;
  ctx.fillRect(left - 2, waterY, right - left + 4, bottom - waterY + 2);
  ctx.restore();

  drawSprite(ctx, "ui/lungs", cx, cy, { h: 76, ay: 0.5 });
  label(ctx, "LUNGS", cx, 184, 12, "#d9f4ff");
}

const STYLE_RANKS = [
  { rank: "F", title: "FALSE", threshold: 0, image: "ui/ranks/rank_f" },
  { rank: "D", title: "DIVZERO", threshold: 100, image: "ui/ranks/rank_d" },
  { rank: "C", title: "CONCATENATION", threshold: 250, image: "ui/ranks/rank_c" },
  { rank: "B", title: "BULLEAN", threshold: 450, image: "ui/ranks/rank_b" },
  { rank: "A", title: "ASSERTION", threshold: 700, image: "ui/ranks/rank_a" },
  { rank: "S", title: "SYNTAX SUGAR", threshold: 1000, image: "ui/ranks/rank_s" },
  { rank: "SS", title: "SHORT-CIRCUIT", threshold: 1400, image: "ui/ranks/rank_ss" },
  { rank: "SSS", title: "STACK OVERFLOW", threshold: 1900, image: "ui/ranks/rank_sss" },
  { rank: "P", title: "THETRUEGEORGEBOOLE", threshold: 2600, image: "ui/ranks/rank_p" },
];

function drawStyle(ctx) {
  const score = Math.max(0, Math.round(game.style || 0));
  const current = [...STYLE_RANKS].reverse().find(entry => score >= entry.threshold) || STYLE_RANKS[0];
  const pop = 1 + game.stylePulse * 0.12;
  // This meter sits directly underneath the health hearts, out of the way of play.
  drawSprite(ctx, current.image, VIEW_W - 174, 194, { h: 27 * pop });
  label(ctx, current.rank + " · " + current.title, VIEW_W - 154, 190, 12, "#ffeaa2", "left");
  label(ctx, String(score), VIEW_W - 154, 207, 12, "#ffffff", "left");
  const feed = (game.styleFeed || []).slice(0, 2);
  feed.forEach((entry, index) => {
    const alpha = Math.min(1, entry.time / 0.5);
    ctx.save(); ctx.globalAlpha = alpha;
    label(ctx, `${entry.label} ${entry.points > 0 ? "+" : ""}${entry.points}`, VIEW_W - 154, 224 + index * 14, 10, entry.points >= 0 ? "#ffe14a" : "#ff8585", "left");
    ctx.restore();
  });
  if (game.combo > 1) label(ctx, "COMBO ×" + game.combo, VIEW_W - 154, 254, 10, "#fff6dc", "left");
}

function drawSlotContents(ctx, slot, x, baseY, width) {
  const item = slot.item;
  if (!item) return;

  if (item.kind === "cart") {
    drawSprite(ctx, storedItemCount(item) ? "tools/cart_right" : "tools/cart_left", x + width / 2, baseY - 4, { h: 34 });
  } else if (item.kind === "basket") {
    drawSprite(ctx, storedItemCount(item) ? "tools/basket_full" : "tools/basket_empty", x + width / 2, baseY - 4, { h: 30 });
  } else if (isWeaponEntry(item)) {
    drawSprite(ctx, weaponSprite(item.id), x + width / 2, baseY - 4, { h: width === 42 ? 34 : 26 });
  } else if (isBagEntry(item)) {
    ctx.fillStyle = "#e7cf9a";
    ctx.strokeStyle = "#3a2a14";
    ctx.lineWidth = 2;
    ctx.fillRect(x + width / 2 - 11, baseY - 27, 22, 22);
    ctx.strokeRect(x + width / 2 - 11, baseY - 27, 22, 22);
    label(ctx, "B", x + width / 2, baseY - 11, 13, "#3a2a14");
  } else {
    drawSprite(ctx, "items/" + item.id, x + width / 2, baseY - 3, { h: 26 });
  }
}

// The same slot sizes, colors, and borders are retained as the original inventory bar.
function drawLoadout(ctx) {
  const slots = inventorySlots();
  const baseY = VIEW_H - 14;

  for (const slot of slots) {
    const isWeaponSlot = slot.index < 2;
    const width = isWeaponSlot ? 42 : 32;
    const height = isWeaponSlot ? 42 : 34;
    const x = isWeaponSlot
      ? 12 + slot.index * 50
      : 12 + 100 + (slot.index - 2) * 36;
    const y = baseY - height;

    ctx.fillStyle = "rgba(20,16,30,0.6)";
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
    if (slot.index === game.george.selectedSlot) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, width - 4, height - 4);
      ctx.restore();
    }
    drawSlotContents(ctx, slot, x, baseY, width);
  }
}

function getActiveChargeInfo(active) {
  const maxCharges = active.maxCharges || 1;
  const charges = active.charges || 0;

  if (charges >= maxCharges) {
    return { ratio: 1, segments: active.chargeRequirement || 1, ready: true };
  }

  if (active.chargeMode === "kills") {
    const req = Math.max(1, active.chargeRequirement || 3);
    const progress = active.killProgress || 0;
return { ratio: Math.min(1, progress / req), segments: req, ready: false };
}
if (active.chargeMode === "overtime") {
const req = Math.max(1, active.chargeSeconds || 28);
const progress = active.chargeProgress || active.chargeTimer || 0;
return { ratio: Math.min(1, progress / req), segments: 1, ready: false };
}
return { ratio: charges > 0 ? 1 : 0, segments: 1, ready: charges > 0 };
}
function drawActiveItemHud(ctx) {
const actives = game.activeItems || [];
if (!actives.length) return;
const slotSize = 46;
const barWidth = 9;
const gap = 5;
const baseY = VIEW_H - 64;
actives.forEach((active, index) => {
const x = 12 + index * (slotSize + barWidth + 14);
const y = baseY - slotSize;
const { ratio, segments, ready } = getActiveChargeInfo(active);
ctx.save();
// Dark translucent backing box matching drawLoadout()
ctx.fillStyle = "rgba(20,16,30,0.6)";
ctx.strokeStyle = ready ? "#ffe14a" : "#000000";
ctx.lineWidth = 3;
ctx.fillRect(x, y, slotSize, slotSize);
ctx.strokeRect(x, y, slotSize, slotSize);
// Subtle golden pulse behind the item sprite when fully charged
if (ready) {
const pulse = 0.55 + Math.sin(game.elapsed * 8) * 0.25;
ctx.fillStyle = "rgba(255, 225, 74, " + (pulse * 0.28) + ")";
ctx.fillRect(x + 2, y + 2, slotSize - 4, slotSize - 4);
}
// Active item sprite
const spriteKey = active.icon || ("shop_items/" + active.id);
ctx.globalAlpha = ready ? 1.0 : 0.6;
drawSprite(ctx, spriteKey, x + slotSize / 2, y + slotSize - 5, { h: slotSize - 10 });
ctx.globalAlpha = 1.0;
// Vertical charge bar right beside the icon
const barX = x + slotSize + gap;
const barY = y;
const barH = slotSize;
ctx.fillStyle = "rgba(20,16,30,0.85)";
ctx.fillRect(barX, barY, barWidth, barH);
// Charge fill rising from the bottom
if (ratio > 0) {
const fillH = Math.round(barH * ratio);
ctx.fillStyle = ready ? "#ffe14a" : "#44dd55";
ctx.fillRect(barX, barY + (barH - fillH), barWidth, fillH);
}
// Crisp black border + horizontal notch dividers for kill-based charges
ctx.strokeStyle = "#000000";
ctx.lineWidth = 2.5;
ctx.strokeRect(barX, barY, barWidth, barH);
if (segments > 1 && segments <= 12) {
ctx.lineWidth = 2;
ctx.beginPath();
for (let i = 1; i < segments; i++) {
const notchY = Math.round(barY + (barH / segments) * i);
ctx.moveTo(barX, notchY);
ctx.lineTo(barX + barWidth, notchY);
}
ctx.stroke();
}
// "SHIFT" keybind label above the primary active item
if (index === 0) {
label(ctx, "SHIFT", x + (slotSize + gap + barWidth) / 2, y - 5, 10, ready ? "#ffe14a" : "#cccccc");
}
ctx.restore();
});
}
export function drawHud(ctx) {
const g = game.george;
if (g.hp < 30) {
const edge = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 200, VIEW_W / 2, VIEW_H / 2, 560);
edge.addColorStop(0, "rgba(200,0,0,0)");
edge.addColorStop(1, "rgba(200,0,0," + (0.35 + Math.sin(game.elapsed * 6) * 0.1) + ")");
ctx.fillStyle = edge;
ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
if (game.phase === "town") drawMinimap(ctx);
else drawList(ctx);
drawTv(ctx);
drawTimer(ctx);
label(ctx, "DAY " + (game.day || 1) + " · ORDER " + (game.order || 1), VIEW_W / 2, 94, 14, "#fff6dc");
drawLungsMeter(ctx);
drawActiveItemHud(ctx);
drawStyle(ctx);
drawLoadout(ctx);
if (game.msg.t > 0) label(ctx, game.msg.text, VIEW_W / 2, VIEW_H - 78, 20, "#fff6dc");
}