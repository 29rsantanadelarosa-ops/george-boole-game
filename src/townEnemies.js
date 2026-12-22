import { enemyKinds } from "./config.js";
import { dist, rand } from "./helpers.js";
import { blocked, moveBody } from "./world.js";

const INITIAL_SWARMS = 10;
const ENEMIES_PER_SWARM = 4;
const MAX_TOWN_ENEMIES = 200;
const SIGHT_RANGE = 420;
const WANDER_SPEED = 38;
const CHASE_SPEED = 165;
const CONTACT_RANGE = 34;
const SWARM_RESPAWN_SECONDS = 7.5;

function insideNoSpawnZone(world, x, y, radius = 0) {
  return (world.noSpawnZones || []).some(zone =>
    x + radius > zone.x && x - radius < zone.x + zone.w &&
    y + radius > zone.y && y - radius < zone.y + zone.h
  );
}

function findSpawnSpot(world, player, avoid = null) {
  for (let attempt = 0; attempt < 180; attempt++) {
    const spot = {
      x: rand(44, world.width - 44),
      y: rand(44, world.height - 44),
    };
    if (dist(spot, player) < 520 || blocked(world, spot.x, spot.y, 16) || insideNoSpawnZone(world, spot.x, spot.y, 20)) continue;
    if (avoid && dist(spot, avoid) > 170) continue;
    return spot;
  }
  const safeFallbacks = [
    { x: world.width - 100, y: world.height - 100 },
    { x: 120, y: world.height - 120 },
    { x: world.width - 120, y: 1200 },
    { x: 200, y: 2200 },
  ];
  return safeFallbacks.find(point => !insideNoSpawnZone(world, point.x, point.y, 20) && !blocked(world, point.x, point.y, 16)) ||
    { x: world.start.x + 250, y: world.start.y + 250 };
}

function makeTownEnemy(x, y) {
  const base = enemyKinds.regular;
  return {
    x,
    y,
    r: 14,
    kind: "regular",
    element: "normal",
    hp: Math.max(18, Math.round(base.hp * 0.8)),
    maxHp: Math.max(18, Math.round(base.hp * 0.8)),
    range: base.range,
    damage: 9,
    state: "wander",
    townEnemy: true,
    aggro: false,
    wanderAngle: Math.random() * Math.PI * 2,
    wanderT: rand(1.1, 3.2),
    attackCd: rand(0.3, 1.2),
    kx: 0,
    ky: 0,
    flash: 0,
    slow: 0,
    slowFactor: 1,
    stun: 0,
    grace: 0,
    poisonT: 0,
    poisonTick: 0,
    poisonMagnitude: 1,
    burnT: 0,
    burnTick: 0,
    burnMagnitude: 1,
    fearT: 0,
    seed: Math.random() * 10,
  };
}

function makeSwarm(world, player, count) {
  const anchor = findSpawnSpot(world, player);
  const enemies = [];
  for (let i = 0; i < count; i++) {
    let spot = anchor;
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = {
        x: anchor.x + rand(-90, 90),
        y: anchor.y + rand(-90, 90),
      };
      if (!blocked(world, candidate.x, candidate.y, 16) && !insideNoSpawnZone(world, candidate.x, candidate.y, 20)) {
        spot = candidate;
        break;
      }
    }
    enemies.push(makeTownEnemy(spot.x, spot.y));
  }
  return enemies;
}

export function createTownEnemySwarms(world, player, swarmCount = INITIAL_SWARMS) {
  const enemies = [];
  for (let i = 0; i < swarmCount; i++) {
    enemies.push(...makeSwarm(world, player, ENEMIES_PER_SWARM));
  }
  return enemies;
}

function separateTownEnemies(enemy, enemies, world, dt) {
  for (const other of enemies) {
    if (other === enemy) continue;
    const distance = dist(enemy, other);
    if (distance <= 0 || distance >= 25) continue;
    const strength = (25 - distance) * 2.2;
    moveBody(world, enemy, ((enemy.x - other.x) / distance) * strength * dt, ((enemy.y - other.y) / distance) * strength * dt);
  }
}

function updateTownEnemy(enemy, game, dt, onPlayerHit, onEnemyDefeated) {
  enemy.flash = Math.max(0, (enemy.flash || 0) - dt);
  enemy.attackCd = Math.max(0, (enemy.attackCd || 0) - dt);
  enemy.slow = Math.max(0, (enemy.slow || 0) - dt);
  enemy.grace = Math.max(0, (enemy.grace || 0) - dt);

  // Preserve combat knockback for town enemies just as in the store AI.
  const knockbackDecay = Math.exp(-9 * dt);
  enemy.kx = (enemy.kx || 0) * knockbackDecay;
  enemy.ky = (enemy.ky || 0) * knockbackDecay;
  moveBody(game.world, enemy, enemy.kx * dt, enemy.ky * dt);

  if (enemy.poisonT > 0) {
    enemy.poisonT -= dt;
    enemy.poisonTick = (enemy.poisonTick || 0) + dt;
    if (enemy.poisonTick >= 1) {
      enemy.poisonTick -= 1;
      enemy.hp -= 2 * (enemy.poisonMagnitude || 1);
    }
  }
  if (enemy.burnT > 0) {
    enemy.burnT -= dt;
    enemy.burnTick = (enemy.burnTick || 0) + dt;
    if (enemy.burnTick >= 1) {
      enemy.burnTick -= 1;
      enemy.hp -= 3 * (enemy.burnMagnitude || 1);
    }
  }
  if (enemy.hp <= 0) {
    onEnemyDefeated(enemy);
    return;
  }

  if (enemy.stun > 0) {
    enemy.stun = Math.max(0, enemy.stun - dt);
    return;
  }

  const player = game.george;
  const distance = dist(enemy, player);
  if (!enemy.aggro && distance <= SIGHT_RANGE) {
    // Aggro is intentionally permanent for the remainder of the delivery phase.
    enemy.aggro = true;
    enemy.state = "chase";
  }

  const speedFactor = enemy.slow > 0 ? (enemy.slowFactor || 0.5) : 1;
  if (enemy.fearT > 0) {
    // Fear may briefly force a retreat, but the permanent aggro flag remains
    // set and the enemy resumes chasing as soon as the effect expires.
    enemy.fearT = Math.max(0, enemy.fearT - dt);
    const away = Math.atan2(enemy.y - player.y, enemy.x - player.x);
    const fearSpeed = CHASE_SPEED * speedFactor * (1 + 0.25 * (enemy.fearMagnitude || 1));
    moveBody(game.world, enemy, Math.cos(away) * fearSpeed * dt, Math.sin(away) * fearSpeed * dt);
    return;
  }

  if (enemy.aggro) {
    const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    if (distance > CONTACT_RANGE - 4) {
      moveBody(game.world, enemy, Math.cos(angle) * CHASE_SPEED * speedFactor * dt, Math.sin(angle) * CHASE_SPEED * speedFactor * dt);
    }
    if (distance <= CONTACT_RANGE && enemy.attackCd <= 0) {
      enemy.attackCd = 1.1;
      onPlayerHit(enemy.damage, enemy.x, enemy.y);
    }
    return;
  }

  enemy.wanderT -= dt;
  if (enemy.wanderT <= 0) {
    enemy.wanderAngle += rand(-1.8, 1.8);
    enemy.wanderT = rand(1.1, 3.2);
  }
  moveBody(
    game.world,
    enemy,
    Math.cos(enemy.wanderAngle) * WANDER_SPEED * dt,
    Math.sin(enemy.wanderAngle) * WANDER_SPEED * dt,
  );
}

export function updateTownEnemies(dt, game, onPlayerHit, onEnemyDefeated) {
  for (const enemy of [...game.enemies]) {
    if (!enemy.townEnemy) continue;
    updateTownEnemy(enemy, game, dt, onPlayerHit, onEnemyDefeated);
    if (game.enemies.includes(enemy)) separateTownEnemies(enemy, game.enemies, game.world, dt);
  }

  game.townEnemySpawnT = (game.townEnemySpawnT ?? SWARM_RESPAWN_SECONDS) - dt;
  if (game.townEnemySpawnT <= 0) {
    if (game.enemies.filter(enemy => enemy.townEnemy).length < MAX_TOWN_ENEMIES) {
      game.enemies.push(...makeSwarm(game.world, game.george, ENEMIES_PER_SWARM));
    }
    game.townEnemySpawnT = SWARM_RESPAWN_SECONDS;
  }
}
