import { game, setTv, say, addStyle } from "./state.js";
import { Weapons, groceries, enemyKinds } from "./config.js";
import { createFoodInstance } from "./food.js";
import { pick, angleDiff, rand } from "./helpers.js";
import { isWeaponEntry } from "./carry.js";
import { burst, floatText, shake, fx } from "./fx.js";
import { playSound } from "./sounds.js";
import {
  triggerOnHit, triggerOnKill, triggerOnDamageTaken,
  resolveProjectileProfile, runItemHooks, applyItemStatMods,
} from "./tagSystem.js";

// ---------- reusable AoE helpers for custom item hooks ----------

export function damageEnemiesInRadius(x, y, radius, damage, knock = 120, opts = {}) {
  let hits = 0;
  for (const e of [...game.enemies]) {
    const dx = e.x - x;
    const dy = e.y - y;
    const d = Math.hypot(dx, dy);
    if (d <= radius + (e.r || 0)) {
      hurtEnemy(e, damage, Math.atan2(dy, dx), knock, opts);
      hits++;
    }
  }
  return hits;
}

export function applyStatusInRadius(x, y, radius, statusType, duration = 2, magnitude = 1) {
  for (const e of game.enemies || []) {
    if (Math.hypot(e.x - x, e.y - y) > radius + (e.r || 0)) continue;
    if (statusType === "fear") {
      e.fearT = Math.max(e.fearT || 0, duration);
      e.fearMagnitude = Math.max(e.fearMagnitude || 0, magnitude);
    } else if (statusType === "poison") {
      e.poisonT = Math.max(e.poisonT || 0, duration);
      e.poisonMagnitude = Math.max(e.poisonMagnitude || 0, magnitude);
    } else if (statusType === "burn") {
      e.burnT = Math.max(e.burnT || 0, duration);
      e.burnMagnitude = Math.max(e.burnMagnitude || 0, magnitude);
    } else if (statusType === "slow") {
      e.slow = Math.max(e.slow || 0, duration);
      e.slowFactor = Math.min(e.slowFactor ?? 1, Math.max(0.1, 1 - 0.5 * magnitude));
    } else if (statusType === "stun" || statusType === "freeze") {
      e.stun = Math.max(e.stun || 0, duration);
    }
  }
}

// ---------- george attacking ----------

function adjustConditionalAttack(attack) {
  const passives = new Set((game.passives || []).map(item => item.id));
  const george = game.george;
  const hpRatio = george.hp / Math.max(1, george.maxHp || 75);
  if (passives.has(">") && hpRatio > 0.9) {
    attack.damage *= 1.22;
    attack.range *= 1.14;
    attack.arc *= 1.12;
  }
  if (passives.has("<") && hpRatio < 0.4) {
    attack.damage *= 0.85;
    attack.range *= 0.9;
    attack.arc *= 0.86;
    attack.cooldown /= 1.18;
  }
  if (passives.has("=") && hpRatio >= 1) {
    attack.damage *= 1.05;
    attack.range *= 1.04;
    attack.cooldown /= 1.05;
  }
  return attack;
}

function attackFor(slot) {
  const g = game.george;
  const preferred = slot === "secondary" ? 1 : 0;
  const alternate = preferred === 0 ? 1 : 0;
  let weaponSlotIndex = null;

  if (isWeaponEntry(g.weaponSlots[preferred])) weaponSlotIndex = preferred;
  else if (isWeaponEntry(g.weaponSlots[alternate])) weaponSlotIndex = alternate;

  if (weaponSlotIndex !== null) {
    const heldWeapon = g.weaponSlots[weaponSlotIndex];
    const definition = Weapons.get(heldWeapon.id);
    if (!definition) return null;

    const multipliers = definition.multipliers;
    const attack = {
      ...definition,
      id: heldWeapon.id,
      damage: Weapons.basePlayerStats.damage * multipliers.damage * (game.statMods?.damageMultiplier || 1),
      cooldown: 1 / (Weapons.basePlayerStats.attackSpeed * multipliers.attackSpeed * (game.statMods?.attackSpeedMultiplier || 1)),
      weapon: true,
      weaponSlotIndex,
    };
    if (heldWeapon.id === "stick") {
      attack.damage = 3 * (game.statMods?.damageMultiplier || 1);
      attack.cooldown = 1 / (7 * (game.statMods?.attackSpeedMultiplier || 1));
      attack.range = 90;
      attack.arc = 0.34;
      attack.knock = 35;
      attack.jab = true;
    }
    if (heldWeapon.id === "BOOLESWORD") {
      const otherSlotOccupied = !!g.weaponSlots[1 - weaponSlotIndex];
      const attacksPerSecond = otherSlotOccupied ? 2 / 3 : 1.8;
      attack.cooldown = 1 / (attacksPerSecond * (game.statMods?.attackSpeedMultiplier || 1));
      attack.damage = 63 * (game.statMods?.damageMultiplier || 1);
      attack.range = 82;
      attack.arc = 2.0;
      attack.knock = 460;
    }
    if (heldWeapon.id === "bag_of_coins") {
      attack.damage = 22 * (game.statMods?.damageMultiplier || 1);
      attack.cooldown = 1 / (1.45 * (game.statMods?.attackSpeedMultiplier || 1));
    }
    if (heldWeapon.id === "faulty_laser_cannon") attack.projectileType = "laser";
    if (heldWeapon.id === "beenades") attack.projectileType = "beenade";
    if (heldWeapon.id === "firecrackers") attack.projectileType = "firecracker";
    return adjustConditionalAttack(attack);
  }

  return adjustConditionalAttack({
    ...Weapons.baseAttacks.punch,
    id: "punch",
    damage: Weapons.baseAttacks.punch.damage * (game.statMods?.damageMultiplier || 1),
    cooldown: Weapons.baseAttacks.punch.cooldown / (game.statMods?.attackSpeedMultiplier || 1),
  });
}

export function tryAttack(slot, fresh) {
  const g = game.george;
  // A held cart is a ram, not a weapon; it cannot perform ordinary attacks.
  if (g.weaponSlots[0]?.kind === "cart" || g.weaponSlots[1]?.kind === "cart") return false;
  if (g.attackCd > 0 || g.status.frozen > 0) return false;
  const a = attackFor(slot);
  if (!a) {
    if (fresh) say("no weapon available");
    return false;
  }
  // Melee attacks use sizeScale immediately; other profile fields are ready for
  // projectile-based weapons without changing the current melee weapon behavior.
  a.projectileProfile = resolveProjectileProfile();
  a.projectileMods = a.projectileProfile.tags;
  a.range *= a.projectileProfile.sizeScale;

  runItemHooks("onAttack", {
    game,
    george: g,
    attack: a,
    slot,
    damageEnemiesInRadius,
    applyStatusInRadius,
  });

  swing(a);
  return true;
}

function swing(a) {
  const g = game.george;
  let cooldown = a.cooldown;
  if (a.projectileType === "laser") cooldown *= 0.72 + Math.random() * 1.05;
  g.attackCd = cooldown;

  if (a.projectileType === "laser") {
    const aimOffset = (Math.random() - 0.5) * 0.5;
    const angle = g.aim + aimOffset;
    const range = Math.max(game.world.width, game.world.height) * 1.2;
    const endX = g.x + Math.cos(angle) * range;
    const endY = g.y + Math.sin(angle) * range;
    game.playerProjectiles ||= [];
    game.playerProjectiles.push({ kind: "laser", x: g.x, y: g.y - 26, endX, endY, life: 0.16, maxLife: 0.16 });
    for (const enemy of [...game.enemies]) {
      if (distanceToSegment(enemy.x, enemy.y, g.x, g.y - 26, endX, endY) > 23 + (enemy.r || 0)) continue;
      hurtEnemy(enemy, a.damage * (0.82 + Math.random() * 0.72), angle, 90, { source: "laser", sourceKey: "faulty_laser_cannon" });
    }
    g.vx -= Math.cos(angle) * 210;
    g.vy -= Math.sin(angle) * 210;
    burst("ui/fx_glow", g.x + Math.cos(angle) * 56, g.y - 24 + Math.sin(angle) * 56, 86, 0.13, angle);
    return;
  }

  if (a.projectileType === "beenade" || a.projectileType === "firecracker") {
    const angle = g.aim + (a.projectileType === "firecracker" ? (Math.random() - 0.5) * 0.15 : (Math.random() - 0.5) * 0.09);
    const speed = a.projectileType === "firecracker" ? 360 : 300;
    const range = a.projectileType === "firecracker" ? 185 : 275;
    const life = range / speed;
    game.playerProjectiles ||= [];
    game.playerProjectiles.push({
      kind: a.projectileType,
      x: g.x + Math.cos(angle) * 18,
      y: g.y - 25 + Math.sin(angle) * 18,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: a.projectileType === "firecracker" ? 7 : 9,
      life,
      damage: a.damage,
      angle,
      weaponId: a.id,
    });
    g.swing = { t: 0, dur: 0.12, id: a.id, weaponSlotIndex: a.weaponSlotIndex ?? null };
    return;
  }

  g.swing = { t: 0, dur: a.jab ? 0.12 : 0.2, id: a.id, weaponSlotIndex: a.weaponSlotIndex ?? null, jab: !!a.jab };
  if (a.id !== "stick") {
    burst("ui/fx_swoosh", g.x + Math.cos(g.aim) * 34, g.y - 26 + Math.sin(g.aim) * 18, 80, 0.16, g.aim);
  }

  let hits = 0;
  let kills = 0;
  for (const e of [...game.enemies]) {
    const dx = e.x - g.x;
    const dy = e.y - g.y;
    const d = Math.hypot(dx, dy);
    const inFront = a.jab
      ? Math.abs(angleDiff(Math.atan2(dy, dx), g.aim)) <= a.arc / 2
      : Math.abs(angleDiff(Math.atan2(dy, dx), g.aim)) <= a.arc / 2 || d < e.r + 12;
    if (d > a.range + e.r || !inFront) continue;
    hits++;
    if (hurtEnemy(e, a.damage, Math.atan2(dy, dx), a.knock, { chill: a.chills, source: "melee", sourceKey: a.id })) kills++;
  }
  if (hits > 0) noteAttack(a.id);
  if (kills > 1) addStyle(15 * (kills - 1), kills === 2 ? "double kill" : "multi kill", g.x, g.y - 70);
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Variety is keyed by the exact set of all distinct sources used in the five-second window.
function noteAttack(id) {
  if (!id || game.phase === "town") return;
  const now = game.elapsed || 0;
  game.recent = (game.recent || []).filter(entry => now - entry.t <= 5);
  game.recent.push({ id, t: now });
  const unique = [];
  for (let index = game.recent.length - 1; index >= 0; index--) {
    const entry = game.recent[index];
    if (!unique.includes(entry.id)) unique.push(entry.id);
  }
  if (unique.length < 3) return;
  const key = unique.sort().join("|");
  game.varietyCooldowns ||= {};
  if (now - (game.varietyCooldowns[key] ?? -Infinity) < 15) return;
  game.varietyCooldowns[key] = now;
  addStyle(75, "VARIETY", game.george.x, game.george.y - 90);
}

function hasPassive(id) {
  return (game.passives || []).some(item => item.id === id);
}

function rollRandomDamage(value) {
  return hasPassive("rand.int()") ? value * (0.5 + Math.random() * 1.5) : value;
}

function removeBrokenCoinBag(item) {
  if (!item || item.id !== "bag_of_coins") return;
  const index = game.george.weaponSlots.findIndex(slot => slot === item || slot?.id === item.id && slot.kind === "weapon");
  if (index < 0) return;
  game.george.weaponSlots[index] = null;
  applyItemStatMods(item, -1);
  game.money += 10;
  floatText(game.george.x, game.george.y - 82, "+$10", "#ffe14a", 20);
  say("the bag of coins broke!");
}

// ---------- enemies taking damage ----------

function splitSpawnBlocked(x, y, radius) {
  const world = game.world;
  if (!world) return false;
  if (x - radius < 0 || y - radius < 0 || x + radius > world.width || y + radius > world.height) return true;
  for (const prop of world.props || []) {
    const solid = prop.solid;
    if (!solid) continue;
    const nearestX = Math.max(solid.x0, Math.min(x, solid.x1));
    const nearestY = Math.max(solid.y0, Math.min(y, solid.y1));
    if ((x - nearestX) ** 2 + (y - nearestY) ** 2 < radius * radius) return true;
  }
  return false;
}

function spawnChemicalSplitChildren(parent, kind) {
  const stats = enemyKinds[kind];
  if (!stats) return;
  const radius = kind === "split1" ? 10 : 8;
  const offsets = [
    [-22, -12], [22, 12], [-30, 8], [30, -8],
    [0, -28], [0, 28], [-38, -22], [38, 22],
  ];
  for (let index = 0; index < 2; index++) {
    let position = null;
    for (const [offsetX, offsetY] of offsets.slice(index * 2, index * 2 + 4)) {
      const x = parent.x + offsetX;
      const y = parent.y + offsetY;
      if (!splitSpawnBlocked(x, y, radius)) {
        position = { x, y };
        break;
      }
    }
    if (!position) position = { x: parent.x + (index ? 22 : -22), y: parent.y + (index ? 10 : -10) };

    game.enemies.push({
      x: position.x,
      y: position.y,
      r: radius,
      kind,
      element: "chemical",
      hp: stats.hp,
      maxHp: stats.hp,
      range: stats.range,
      state: "chase",
      t: 0,
      cd: 0.2,
      kx: (index ? 1 : -1) * 55,
      ky: (index ? 1 : -1) * 25,
      flash: 0,
      slow: 0,
      stun: 0,
      grace: 0.25,
      loot: null,
      lockAng: 0,
      hitDone: false,
      minD: 999,
      flee: 0,
      seed: Math.random() * 10,
      poisonT: 0,
      poisonTick: 0,
      burnT: 0,
      burnTick: 0,
      fearT: 0,
      spitCd: 999,
      contactCd: kind === "split2" ? 0.6 : 0,
    });
  }
}


export function hurtEnemy(e, damage, angle, knock, opts = {}) {
  damage = rollRandomDamage(damage);
  const baseCritChance = Number(game.statMods?.critChance ?? 0.005) + Number(game.statMods?.critChanceBonus || 0);
  const critMultiplier = Number(game.statMods?.critChanceMultiplier ?? 1);
  const critChance = Math.max(0, Math.min(1, baseCritChance * critMultiplier));
  const critical = Math.random() < critChance;
  if (critical) damage *= Number(game.statMods?.critDamageMultiplier || 2);
  const finalDamage = Math.max(0, damage);
  e.hp -= finalDamage;
  triggerOnHit(opts.source || "melee", e);
  runItemHooks("onHit", {
    game, george: game.george, enemy: e, damage: finalDamage, angle, knock,
    source: opts.source || "melee", sourceKey: opts.sourceKey || opts.source || "melee",
    damageEnemiesInRadius, applyStatusInRadius,
  });
  e.flash = 0.12;
  e.kx = Math.cos(angle) * knock;
  e.ky = Math.sin(angle) * knock;
  e.stun = Math.max(e.stun || 0, knock >= 300 ? 0.28 : 0.15);
  if (opts.chill) e.slow = 2.5;
  floatText(e.x, e.y - 62, String(Math.round(finalDamage * 10) / 10), critical ? "#ffe14a" : "#ffffff", critical ? 18 : 14);
  burst("ui/fx_impact", e.x, e.y - 30, critical ? 62 : 52, 0.16);
  playSound("impact", critical ? 0.17 : 0.42);
  game.hitstop = Math.max(game.hitstop, critical ? 0.07 : 0.045);
  shake(critical ? 4.5 : 3);
  noteAttack(opts.sourceKey || opts.source || "melee");
  if (e.hp <= 0) {
    killEnemy(e);
    return true;
  }
  return false;
}

export function killEnemy(e) {
  const enemyIndex = game.enemies.indexOf(e);
  if (enemyIndex >= 0) game.enemies.splice(enemyIndex, 1);
  if (e.element === "chemical" && e.kind !== "split2") {
    spawnChemicalSplitChildren(e, e.kind === "split1" ? "split2" : "split1");
  }
  game.stats.kills++;
  triggerOnKill();
  runItemHooks("onKill", {
    game,
    george: game.george,
    enemy: e,
    damageEnemiesInRadius,
    applyStatusInRadius,
  });
  for (const active of game.activeItems || []) {
    if (active.chargeMode !== "kills" || (active.charges || 0) >= (active.maxCharges || 1)) continue;
    active.killProgress = (active.killProgress || 0) + 1;
    if (active.killProgress >= (active.chargeRequirement || 3)) {
      active.killProgress = 0;
      active.charges = Math.min(active.maxCharges || 1, (active.charges || 0) + 1);
    }
  }

  // a killed thief gives back whatever it grabbed
  if (e.loot) {
    if (e.loot.kind === "cart" || e.loot.kind === "basket") {
      e.loot.stolen = false;
      e.loot.dropped = true;
      e.loot.x = e.x;
      e.loot.y = e.y;
    } else {
      e.loot.x = e.x;
      e.loot.y = e.y;
      game.floor.push(e.loot);
    }
    say("got it back");
  }

  // shoppers pushing baskets and carts drop randomized groceries
  if (e.kind === "basket" || e.kind === "cart") {
    for (let i = 0; i < (e.kind === "cart" ? 2 : 1); i++) {
      const base = pick(groceries);
      const item = createFoodInstance(base);
      const discounted = Math.random() < 0.6;

      game.floor.push({
        kind: "item",
        x: e.x + rand(-26, 26),
        y: e.y + rand(-10, 22),
        item,
        discounted,
        paid: false,
        dropped: false,
        price: discounted ? Math.ceil(base.price / 2) : base.price,
        phase: Math.random() * 6,
      });
    }

    if (Math.random() < 0.15) {
      game.floor.push({
        kind: "potion",
        x: e.x,
        y: e.y + 20,
        dropped: false,
        phase: 0
      });
    }
  }

  // Delivery-phase enemies can still be defeated and trigger ordinary item
  // effects, but they never create Style, combos, or multikill rewards.
  if (e.townEnemy || game.phase === "town") {
    setTv("happy", 1.1);
    fx.parts.push({ key: "enemies/normal_ko", x: e.x, y: e.y + 6, size: 38, life: 0.9, max: 0.9, rot: 0, rise: 0, flat: true });
    return;
  }

  game.combo++;
  game.comboT = 2.5;
  addStyle(10 + (game.combo - 1) * 5, game.combo > 1 ? "combo x" + game.combo : "", e.x, e.y - 76);
  setTv("happy", 1.1);
  fx.parts.push({ key: "enemies/normal_ko", x: e.x, y: e.y + 6, size: 38, life: 0.9, max: 0.9, rot: 0, rise: 0, flat: true });
}

// ---------- george taking damage ----------

function projectileBlocked(x, y, radius) {
  const world = game.world;
  if (!world || x < radius || y < radius || x > world.width - radius || y > world.height - radius) return true;
  for (const prop of world.props || []) {
    const solid = prop.solid;
    if (!solid) continue;
    const nx = Math.max(solid.x0, Math.min(x, solid.x1));
    const ny = Math.max(solid.y0, Math.min(y, solid.y1));
    if ((x - nx) ** 2 + (y - ny) ** 2 < radius * radius) return true;
  }
  return false;
}

function explodePlayerProjectile(projectile, x, y) {
  if (projectile.kind === "firecracker") {
    damageEnemiesInRadius(x, y, 62, projectile.damage * 1.25, 120, { source: "firecracker", sourceKey: "firecrackers" });
    for (const enemy of game.enemies) {
      if (Math.hypot(enemy.x - x, enemy.y - y) <= 62 + (enemy.r || 0) && Math.random() < 0.32) {
        enemy.burnT = Math.max(enemy.burnT || 0, 2);
        enemy.burnMagnitude = Math.max(enemy.burnMagnitude || 0, 0.45);
      }
    }
    burst("ui/fx_fire", x, y - 12, 84, 0.24);
  } else if (projectile.kind === "beenade") {
    damageEnemiesInRadius(x, y, 42, Math.max(2, projectile.damage * 0.35), 80, { source: "beenade", sourceKey: "beenades" });
    game.bees ||= [];
    for (let index = 0; index < 3; index++) {
      game.bees.push({ x: x + (Math.random() - 0.5) * 28, y: y + (Math.random() - 0.5) * 28, life: 5, stung: false, target: null, hitCd: 0, seed: Math.random() * 8 });
    }
    burst("shop_items/beeswarm", x, y - 14, 48, 0.4);
  }
}

export function updatePlayerProjectiles(dt) {
  for (const projectile of [...(game.playerProjectiles || [])]) {
    projectile.life -= dt;
    if (projectile.kind === "laser") {
      if (projectile.life <= 0) game.playerProjectiles.splice(game.playerProjectiles.indexOf(projectile), 1);
      continue;
    }
    const nextX = projectile.x + projectile.vx * dt;
    const nextY = projectile.y + projectile.vy * dt;
    let collided = projectileBlocked(nextX, nextY, projectile.r || 7);
    if (!collided) {
      for (const enemy of game.enemies || []) {
        if (Math.hypot(enemy.x - nextX, enemy.y - nextY) <= (enemy.r || 12) + (projectile.r || 7)) { collided = true; break; }
      }
    }
    if (collided || projectile.life <= 0) {
      const x = collided ? projectile.x : nextX;
      const y = collided ? projectile.y : nextY;
      game.playerProjectiles.splice(game.playerProjectiles.indexOf(projectile), 1);
      explodePlayerProjectile(projectile, x, y);
    } else {
      projectile.x = nextX; projectile.y = nextY;
    }
  }
  for (const bee of [...(game.bees || [])]) {
    bee.life -= dt;
    bee.hitCd = Math.max(0, (bee.hitCd || 0) - dt);
    const living = (game.enemies || []).filter(enemy => enemy.hp > 0);
    let target = bee.target && living.includes(bee.target) ? bee.target : null;
    if (!target) {
      target = living.sort((a, b) => Math.hypot(a.x - bee.x, a.y - bee.y) - Math.hypot(b.x - bee.x, b.y - bee.y))[0] || null;
      bee.target = target;
    }
    if (target) {
      const dx = target.x - bee.x, dy = target.y - bee.y;
      const distance = Math.hypot(dx, dy) || 1;
      const speed = 190;
      bee.x += dx / distance * speed * dt;
      bee.y += dy / distance * speed * dt;
      if (!bee.stung && distance < (target.r || 12) + 14) {
        bee.stung = true;
        hurtEnemy(target, 2, Math.atan2(dy, dx), 35, { source: "bee", sourceKey: "beenades" });
        target.poisonT = Math.max(target.poisonT || 0, 5);
        target.poisonMagnitude = Math.max(target.poisonMagnitude || 0, 0.55);
      }
    }
    if (bee.life <= 0) game.bees.splice(game.bees.indexOf(bee), 1);
  }
}

export function applyStatus(element) {
  const g = game.george;
  if (element === "candy") element = pick(["chemical", "flaming", "frozen"]);
  if (element === "chemical") {
    g.status.poison = 6;
    burst("ui/fx_poison", g.x, g.y - 40, 70, 0.5);
  }
  if (element === "flaming") {
    g.status.burn = 6;
    burst("ui/fx_fire", g.x, g.y - 30, 60, 0.5);
  }
  if (element === "frozen") {
    // being hit again while chilled freezes george in place for a moment
    if (g.status.chill > 0 && g.chillHits >= 1) {
      g.status.frozen = 1.1;
      g.status.chill = 0;
      g.chillHits = 0;
      burst("ui/fx_ice", g.x, g.y - 30, 90, 0.6);
    } else {
      g.status.chill = 4;
      g.chillHits++;
    }
  }
}

export function hurtGeorge(damage, element, fromX, fromY, options = {}) {
  const g = game.george;
  if (g.invuln > 0) return false;
  if (hasPassive("brontens_blessing") && (game.phaseShieldHits ?? 1) > 0) {
    game.phaseShieldHits = Math.max(0, (game.phaseShieldHits ?? 1) - 1);
    floatText(g.x, g.y - 80, "BRONTEN'S BLESSING", "#fff2a0", 19);
    burst("ui/fx_glow", g.x, g.y - 25, 100, 0.3);
    setTv("happy", 0.7);
    return false;
  }
  damage = rollRandomDamage(damage);
  damage = triggerOnDamageTaken(damage);
  const dmgCtx = { game, george: g, damage, element, fromX, fromY, damageEnemiesInRadius };
  runItemHooks("onDamageTaken", dmgCtx);
  damage = dmgCtx.damage;
  if (damage <= 0) {
    setTv("happy", 0.65);
    return false;
  }
  const actualHealthDamage = Math.min(g.hp, damage);
  g.hp = Math.max(0, g.hp - damage);
  game.orderDamageTaken = (game.orderDamageTaken || 0) + actualHealthDamage;
  g.invuln = 0.9;
  game.combo = 0;
  game.comboT = 0;
  game.hitstop = 0.09;
  const away = Math.atan2(g.y - fromY, g.x - fromX);
  g.vx += Math.cos(away) * 240;
  g.vy += Math.sin(away) * 240;
  shake(7);
  setTv("hurt", 1.3);
  floatText(g.x, g.y - 74, "-" + Math.round(damage), "#ff5555", 20);
  burst("ui/fx_impact", g.x, g.y - 34, 64, 0.2);
  if (options.applyStatus !== false) applyStatus(element);
  return true;
}

// dodging by a hair is rewarded, but not twice in a row
export function nearMiss() {
const g = game.george;
if (game.nearMissCd > 0 || g.invuln > 0) return;
game.nearMissCd = 0.8;
addStyle(25, "close call", g.x, g.y - 80);
setTv("happy", 0.9);
}