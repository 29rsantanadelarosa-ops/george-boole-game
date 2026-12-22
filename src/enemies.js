import { game, say, setTv } from "./state.js";
import { enemyKinds, looks, VIEW_W, VIEW_H } from "./config.js";
import { dist } from "./helpers.js";
import { blocked, moveBody, openSpot, zoneAt } from "./world.js";
import { hurtGeorge, hurtEnemy, nearMiss, killEnemy } from "./combat.js";
import { burst, shake, floatText } from "./fx.js";
import { findPath, pathLength } from "./pathfinding.js";

// ---------- spawning ----------

function chooseKind(element) {
  const t = game.orderElapsed ?? game.elapsed;
  const r = Math.random();
  let kind = "regular";
  // Smart enemies are introduced gradually; Dumb retains its original behavior.
  if (element === "normal" && t >= 30 && r < 0.13) kind = "smart";
  else if (t >= 60 && r < 0.12) kind = "cart";
  else if (t >= 40 && r < 0.3) kind = "basket";
  else if (t >= 20 && r < 0.42) kind = "thief";
  else kind = Math.random() < (element === "normal" ? 0.55 : 0.3) ? "dumb" : "regular";

  const looksLike = looks[element];
  if (kind === "cart" && !looksLike.includes("cart")) kind = looksLike.includes("basket") ? "basket" : "regular";
  if (kind === "basket" && !looksLike.includes("basket")) kind = looksLike.includes("cart") ? "cart" : "regular";
  return kind;
}

function spawnEnemy() {
  const g = game.george;
  const cam = game.cam;
  let spot = openSpot(game.world, null);
  for (let i = 0; i < 40; i++) {
    const onScreen = spot.x > cam.x - 60 && spot.x < cam.x + VIEW_W + 60 && spot.y > cam.y - 60 && spot.y < cam.y + VIEW_H + 60;
    if (!onScreen && dist(spot, g) > 380) break;
    spot = openSpot(game.world, null);
  }
  const zone = zoneAt(spot.x, spot.y, game.world);
  const element = zone ? zone.element : "normal";
  const kind = chooseKind(element);
  const k = enemyKinds[kind];
  game.enemies.push({
    x: spot.x, y: spot.y, r: 14, kind, element, hp: k.hp, maxHp: k.hp, range: k.range,
    state: "chase", t: 0, cd: 1, kx: 0, ky: 0, flash: 0, slow: 0, stun: 0, grace: 0.9,
    loot: null, lockAng: 0, hitDone: false, minD: 999, flee: 0, seed: Math.random() * 10,
    poisonT: 0, poisonTick: 0, burnT: 0, burnTick: 0, fearT: 0,
    spitCd: element === "chemical" ? 0.9 + Math.random() * 1.2 : 999,
    vx: 0, vy: 0, headingX: 0, headingY: 0, navTimer: 0, navPath: [], navGoal: null,
  });
}

export function updateSpawner(dt) {
  const t = game.orderElapsed ?? game.elapsed;
  [70, 100].forEach((at, i) => {
    if (t < at || game.surges[i]) return;
    game.surges[i] = true;
    say("rush hour!", 2);
    setTv("angry", 2);
    for (let n = 0; n < 3; n++) spawnEnemy();
  });
  const cap = Math.min(9, 3 + Math.floor(t / 20));
  game.spawnT -= dt;
  if (game.spawnT <= 0 && game.enemies.length < cap) {
    spawnEnemy();
    game.spawnT = Math.max(1.8, 4.5 - t / 40);
  }
}

// ---------- behavior ----------

function makeSplit2Enemy(x, y) {
  const kind = "split2";
  const k = enemyKinds[kind];
  return {
    x, y, r: 8, kind, element: "chemical", hp: k.hp, maxHp: k.hp, range: k.range,
    state: "chase", t: 0, cd: 0.2, kx: 0, ky: 0, flash: 0, slow: 0, stun: 0,
    grace: 0.15, loot: null, lockAng: 0, hitDone: false, minD: 999, flee: 0,
    seed: Math.random() * 10, poisonT: 0, poisonTick: 0, burnT: 0,
    burnTick: 0, fearT: 0, contactCd: 0.65, spitCd: 999,
    vx: 0, vy: 0, headingX: 0, headingY: 0, navTimer: 0, navPath: [], navGoal: null,
  };
}

function landSplit2(projectile, x = projectile.x, y = projectile.y) {
  const candidates = [
    [x, y], [x - 18, y - 12], [x + 18, y - 12],
    [x - 18, y + 12], [x + 18, y + 12], [x - 30, y], [x + 30, y],
  ];
  let position = null;
  for (const [px, py] of candidates) {
    if (!blocked(game.world, px, py, 8)) {
      position = { x: px, y: py };
      break;
    }
  }
  if (!position) position = openSpot(game.world, null);
  game.enemies.push(makeSplit2Enemy(position.x, position.y));
  burst("ui/fx_poison", position.x, position.y - 10, 34, 0.18);
}

export function updateEnemyProjectiles(dt) {
  if (!Array.isArray(game.projectiles) || !game.projectiles.length) return;
  const g = game.george;
  for (const projectile of [...game.projectiles]) {
    projectile.life -= dt;
    const nextX = projectile.x + projectile.vx * dt;
    const nextY = projectile.y + projectile.vy * dt;
    const blockedAhead = blocked(game.world, nextX, nextY, projectile.r || 7);
    const reachesPlayer = Math.hypot(nextX - g.x, nextY - (g.y - 12)) <= (g.r || 14) + (projectile.r || 7) + 2;

    if (blockedAhead || reachesPlayer || projectile.life <= 0) {
      game.projectiles.splice(game.projectiles.indexOf(projectile), 1);
      let landingX = projectile.x;
      let landingY = projectile.y;
      if (reachesPlayer) {
        const length = Math.hypot(projectile.vx, projectile.vy) || 1;
        landingX = g.x - projectile.vx / length * ((g.r || 14) + 12);
        landingY = g.y - 12 - projectile.vy / length * ((g.r || 14) + 12);
      }
      landSplit2(projectile, landingX, landingY);
      continue;
    }

    projectile.x = nextX;
    projectile.y = nextY;
    projectile.angle = Math.atan2(projectile.vy, projectile.vx);
  }
}

function updateSplit2(e, speed, dt) {
  const g = game.george;
  e.contactCd = Math.max(0, (e.contactCd || 0) - dt);
  const decay = Math.exp(-9 * dt);
  e.kx *= decay;
  e.ky *= decay;
  moveBody(game.world, e, e.kx * dt, e.ky * dt);

  if (e.stun <= 0) {
    const dx = g.x - e.x;
    const dy = g.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    followPath(e, g, speed, dt, 0.45);
    if (d <= e.r + g.r + 5 && e.contactCd <= 0) {
      hurtGeorge(enemyKinds.split2.damage, "chemical", e.x, e.y);
      e.contactCd = enemyKinds.split2.cooldown;
    }
  }
  separate(e, dt);
}

export function updateEnemies(dt) {
  for (const e of [...game.enemies]) {
    const k = enemyKinds[e.kind];
    e.cd -= dt;
    e.flash -= dt;
    e.slow -= dt;
    e.stun -= dt;
    e.grace -= dt;
    e.spitCd = Math.max(0, (e.spitCd ?? 999) - dt);
    if (e.poisonT > 0) {
      e.poisonT -= dt;
      e.poisonTick = (e.poisonTick || 0) + dt;
      if (e.poisonTick >= 1) {
        e.poisonTick -= 1;
        const biohazardBoost = (game.passives || []).some(item => item.id === "biohazard") ? 1.2 : 1;
        e.hp -= 2 * (e.poisonMagnitude || 1) * biohazardBoost;
      }
    }
    if (e.burnT > 0) {
      e.burnT -= dt;
      e.burnTick = (e.burnTick || 0) + dt;
      if (e.burnTick >= 1) {
        e.burnTick -= 1;
        e.hp -= 3 * (e.burnMagnitude || 1);
      }
    }
    if (e.hp <= 0) {
      killEnemy(e);
      continue;
    }

    // Fear is a temporary flee reaction; unlike thieves escaping with loot,
    // feared enemies return to normal behavior when the effect expires.
    if (e.fearT > 0 && e.stun <= 0) {
      e.fearT = Math.max(0, e.fearT - dt);
      const away = Math.atan2(e.y - game.george.y, e.x - game.george.x);
      const fearSpeed = k.speed * (e.slow > 0 ? (e.slowFactor || 0.5) : 1) * (1 + 0.25 * (e.fearMagnitude || 1));
      moveBody(game.world, e, Math.cos(away) * fearSpeed * dt, Math.sin(away) * fearSpeed * dt);
      separate(e, dt);
      continue;
    }

    if (!game.enemies.includes(e)) continue;

    const speed = k.speed * (e.slow > 0 ? (e.slowFactor || 0.5) : 1);
    if (e.kind === "split2") {
      updateSplit2(e, speed, dt);
      continue;
    }
    const decay = Math.exp(-9 * dt);
    e.kx *= decay;
    e.ky *= decay;
    moveBody(game.world, e, e.kx * dt, e.ky * dt);

    if (!game.enemies.includes(e) || e.stun > 0) continue;
    if (e.state === "chase") {
      const oldX = e.x, oldY = e.y;
      chase(e, k, speed, dt);
      const movedX = dt > 0 ? (e.x - oldX) / dt : 0;
      const movedY = dt > 0 ? (e.y - oldY) / dt : 0;
      e.vx = movedX;
      e.vy = movedY;
      const movedSpeed = Math.hypot(movedX, movedY);
      if (movedSpeed > 1) { e.headingX = movedX / movedSpeed; e.headingY = movedY / movedSpeed; }
    } else if (e.state === "windup") windup(e, k, dt);
    else if (e.state === "charge") charge(e, k, dt);
    else if (e.state === "flee") flee(e, speed, dt);
    else if (e.state === "recover") {
      e.t -= dt;
      if (e.t <= 0) e.state = "chase";
    }
    separate(e, dt);
  }
}

// thieves go for anything george dropped, including a parked cart
function findBait(e) {
  let best = null;
  let bestD = 450;
  for (const f of game.floor) {
    if (!f.dropped) continue;
    const d = dist(e, f);
    if (d < bestD) {
      best = f;
      bestD = d;
    }
  }
  const cart = game.cart;
  if (cart && cart.dropped && !cart.stolen && dist(e, cart) < bestD) {
    best = cart;
    bestD = dist(e, cart);
  }
  for (const basket of game.baskets || []) {
    if (basket.dropped && !basket.stolen && dist(e, basket) < bestD) {
      best = basket;
      bestD = dist(e, basket);
    }
  }
  return best;
}

function steal(e, bait) {
  if (bait.kind === "cart" || bait.kind === "basket") {
    bait.stolen = true;
    e.loot = bait;
  } else {
    game.floor.splice(game.floor.indexOf(bait), 1);
    e.loot = bait;
  }
  e.state = "flee";
  e.flee = 9;
  setTv("angry", 1.3);
  say("thief! kill it to get it back");
}

function followPath(e, target, speed, dt, refresh = 0.45) {
  e.navTimer = Math.max(0, (e.navTimer || 0) - dt);
  const changedGoal = !e.navGoal || Math.hypot(target.x - e.navGoal.x, target.y - e.navGoal.y) > 56;
  if (e.navTimer <= 0 || changedGoal || !e.navPath?.length) {
    e.navPath = findPath(game.world, e, target, e.r || 14);
    e.navGoal = { x: target.x, y: target.y };
    e.navTimer = refresh;
  }
  while (e.navPath?.length && Math.hypot(e.navPath[0].x - e.x, e.navPath[0].y - e.y) < 22) e.navPath.shift();
  const waypoint = e.navPath?.[0] || target;
  const dx = waypoint.x - e.x;
  const dy = waypoint.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const step = Math.min(speed * dt, Math.max(0, d - 3));
  const beforeX = e.x, beforeY = e.y;
  moveBody(game.world, e, dx / d * step, dy / d * step);
  const vx = dt > 0 ? (e.x - beforeX) / dt : 0;
  const vy = dt > 0 ? (e.y - beforeY) / dt : 0;
  e.vx = vx; e.vy = vy;
  const magnitude = Math.hypot(vx, vy);
  if (magnitude > 1) { e.headingX = vx / magnitude; e.headingY = vy / magnitude; }
}

function chooseSmartIntercept(e, speed) {
  const g = game.george;
  const playerSpeed = Math.hypot(g.vx || 0, g.vy || 0);
  // A stationary player has no forward intercept lane; the caller falls back to the player.
  if (playerSpeed < 8) return null;
  const dirX = g.vx / playerSpeed;
  const dirY = g.vy / playerSpeed;
  const effectivePlayerSpeed = playerSpeed;
  const candidates = [];
  for (let time = 0.45; time <= 2.4; time += 0.25) {
    const point = {
      x: Math.max(18, Math.min(game.world.width - 18, g.x + dirX * effectivePlayerSpeed * time)),
      y: Math.max(18, Math.min(game.world.height - 18, g.y + dirY * effectivePlayerSpeed * time)),
    };
    const path = findPath(game.world, e, point, e.r || 14);
    if (!path.length) continue;
    const enemyTime = pathLength(path, e) / Math.max(1, speed);
    if (enemyTime > time) continue;

    // Other enemies' current heading and likely future position are included
    // so smart enemies spread across useful intercept lanes rather than pile up.
    let contested = 0;
    for (const other of game.enemies) {
      if (other === e || other.townEnemy) continue;
      const otherSpeed = enemyKinds[other.kind]?.speed || 90;
      const hx = other.headingX || 0, hy = other.headingY || 0;
      const projected = {
        x: other.x + hx * otherSpeed * Math.min(time, 1.2),
        y: other.y + hy * otherSpeed * Math.min(time, 1.2),
      };
      const currentDistance = Math.hypot(point.x - other.x, point.y - other.y);
      const projectedDistance = Math.hypot(point.x - projected.x, point.y - projected.y);
      const headingDot = hx * (point.x - other.x) / Math.max(1, currentDistance) + hy * (point.y - other.y) / Math.max(1, currentDistance);
      if (currentDistance / otherSpeed < enemyTime + 0.12 && headingDot > 0.15) contested += 0.7;
      else if (projectedDistance < 100) contested += 0.35;
    }
    candidates.push({ point, path, time, enemyTime, score: time - enemyTime - contested });
  }
  candidates.sort((a, b) => b.score - a.score || a.time - b.time);
  return candidates[0] || null;
}

function chase(e, k, speed, dt) {
  const g = game.george;
  let target = g;
  let bait = null;
  if (e.kind === "thief") {
    bait = findBait(e);
    if (bait) target = bait;
  }

  const dx = target.x - e.x;
  const dy = target.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  let ux = dx / d;
  let uy = dy / d;

  // Dumb enemies retain their original, readable sine-wave steering exactly.
  if (e.kind === "dumb") {
    const sway = Math.sin(game.elapsed * 2.2 + e.seed) * 0.9;
    const px = -uy;
    const py = ux;
    ux += px * sway;
    uy += py * sway;
    const stopAt = target !== g ? 10 : e.kind === "cart" ? 200 : Math.max(18, e.range * 0.7);
    if (d > stopAt) moveBody(game.world, e, ux * speed * dt, uy * speed * dt);
  } else if (e.kind === "regular" || e.kind === "smart" || e.kind === "split1" || e.kind === "thief") {
    const stopAt = target !== g ? 10 : Math.max(18, e.range * 0.7);
    if (d > stopAt) {
      if (e.kind === "smart" && target === g) {
        e.interceptTimer = Math.max(0, (e.interceptTimer || 0) - dt);
        if (e.interceptTimer <= 0 || !e.interceptPoint) {
          const intercept = chooseSmartIntercept(e, speed);
          e.interceptPoint = intercept?.point || null;
          e.navPath = intercept?.path || [];
          e.navGoal = e.interceptPoint ? { ...e.interceptPoint } : null;
          e.navTimer = 0.65;
          e.interceptTimer = 0.55;
        }
        if (e.interceptPoint) followPath(e, e.interceptPoint, speed, dt, 0.65);
        else followPath(e, target, speed, dt, 0.4);
      } else if (e.kind === "regular" || e.kind === "split1" || e.kind === "thief") {
        followPath(e, target, speed, dt, 0.5);
      } else {
        moveBody(game.world, e, ux * speed * dt, uy * speed * dt);
      }
    }
  } else {
    // Cart and basket shoppers retain their current direct approach/charge setup.
    const stopAt = e.kind === "cart" ? 200 : Math.max(18, e.range * 0.7);
    if (d > stopAt) moveBody(game.world, e, ux * speed * dt, uy * speed * dt);
  }

  const canSpit = e.element === "chemical" && e.kind !== "split1" && e.kind !== "split2" &&
    target === g && d >= 115 && d <= 430 && e.spitCd <= 0;
  if (canSpit) {
    const length = Math.hypot(dx, dy) || 1;
    const projectileSpeed = 285;
    game.projectiles = game.projectiles || [];
    game.projectiles.push({ kind: "split2", x: e.x, y: e.y - 18, vx: dx / length * projectileSpeed, vy: dy / length * projectileSpeed, angle: Math.atan2(dy, dx), r: 7, life: 1.45 });
    e.spitCd = 2.8 + Math.random() * 0.65;
    burst("ui/fx_poison", e.x, e.y - 20, 28, 0.16);
    return;
  }
  if (bait && d < 24) return steal(e, bait);
  if (target !== g || e.grace > 0 || e.cd > 0) return;
  if (e.kind === "cart" ? d > 90 && d < 340 : d < e.range + 14) {
    e.state = "windup";
    e.t = k.windup;
    e.lockAng = Math.atan2(g.y - e.y, g.x - e.x);
  }
}

function windup(e, k, dt) {
  e.t -= dt;
  if (e.t > 0) return;
  if (e.kind === "cart") {
    e.state = "charge";
    e.t = 0.5;
    e.hitDone = false;
    e.minD = 999;
    return;
  }
  const g = game.george;
  const d = dist(e, g);
  if (d <= e.range + g.r) hurtGeorge(k.damage, e.element, e.x, e.y);
  else if (d <= e.range + g.r + 26) nearMiss();
  e.state = "recover";
  e.t = k.recover;
  e.cd = k.cooldown;
}

// the cart shopper picks a line, waits, then rushes down it
function charge(e, k, dt) {
  const g = game.george;
  e.t -= dt;
  const bumped = moveBody(game.world, e, Math.cos(e.lockAng) * 340 * dt, Math.sin(e.lockAng) * 340 * dt);
  const d = dist(e, g);
  e.minD = Math.min(e.minD, d);
  if (!e.hitDone && d < e.r + g.r + 6) e.hitDone = hurtGeorge(k.damage, e.element, e.x, e.y);
  if (bumped) {
    e.stun = 0.9;
    shake(5);
    burst("ui/fx_impact", e.x, e.y - 30, 70, 0.2);
    floatText(e.x, e.y - 70, "crash", "#ffffff", 16);
  }
  if (e.t <= 0 || bumped) {
    if (!e.hitDone && e.minD < 46) nearMiss();
    e.state = "recover";
    e.t = k.recover;
    e.cd = k.cooldown;
  }
}

function flee(e, speed, dt) {
  const g = game.george;
  const away = Math.atan2(e.y - g.y, e.x - g.x);
  moveBody(game.world, e, Math.cos(away) * speed * 1.25 * dt, Math.sin(away) * speed * 1.25 * dt);
  e.flee -= dt;
  if (e.flee > 0) return;
  game.enemies.splice(game.enemies.indexOf(e), 1);
  say("the thief got away");
  // the store puts a stolen cart back at the cart return, empty
  if (e.loot && (e.loot.kind === "cart" || e.loot.kind === "basket")) {
    const returnStations = game.world.props.filter(p => p.type === "cartreturn");
    const ret = e.loot.kind === "basket" ? (returnStations[1] || returnStations[0]) : returnStations[0];
    e.loot.stolen = false;
    e.loot.dropped = true;
    e.loot.items.fill(null);
    e.loot.x = ret.x;
    e.loot.y = ret.y - 48;
  }
}

// enemies push each other apart so they do not stack
function separate(e, dt) {
  for (const other of game.enemies) {
    const d = dist(e, other);
    if (other !== e && d > 0 && d < 24) moveBody(game.world, e, ((e.x - other.x) / d) * 70 * dt, ((e.y - other.y) / d) * 70 * dt);
  }
}


