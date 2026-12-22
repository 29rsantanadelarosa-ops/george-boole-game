import {
  statMod, onHitEffect, onKillEffect, onDamageTaken, projectileMod,
  sales, economyMod, foodPreservation, activeTrigger,
} from "./tagSystem.js";
import { spawnShockwave, shake } from "./fx.js";
import { game, say } from "./state.js";
import { applyItemStatMods } from "./tagSystem.js";

function breakCoinBag(item) {
  const george = game.george;
  if (!george || !item) return;
  const index = george.weaponSlots.findIndex(slot => slot === item || (slot?.kind === "weapon" && slot.id === "bag_of_coins"));
  if (index < 0) return;
  george.weaponSlots[index] = null;
  applyItemStatMods(item, -1);
  game.money += 10;
  say("the bag of coins broke! +$10", 2);
}

function bagCoinHit({ item, source }) {
  if (item?.id !== "bag_of_coins" || source === "cartRam") return;
  if (Math.random() < 0.4) {
    game.money += 1;
    // Small coin feedback is intentionally attached to the hit, not the kill.
  }
  const luck = Math.max(0, Number(game.statMods?.luck || 0));
  const chance = Math.max(0.001, (item.breakChance ?? 0.005) - luck * 0.001);
  item.breakChance = Math.min(0.9, (item.breakChance ?? 0.005) + 0.005);
  if (Math.random() < chance) breakCoinBag(item);
}

function bagCoinDamageTaken({ item }) {
  if (item?.id !== "bag_of_coins") return;
  item.breakChance = Math.min(0.9, (item.breakChance ?? 0.005) + 0.02);
}

export const ITEM_REGISTRY = {
  weapons: [
    {
      id: "hammer", name: "Hammer", price: 15, icon: "tools/hammer",
      description: "A heavy, dependable hit.",
      tags: [statMod("damage", 1.08, true), onHitEffect("slow", "meleeOnly", 0.14, 0, 1.5, 1)], tier: 1,
    },
    {
      id: "pan", name: "Frying Pan", price: 20, icon: "tools/pan",
      description: "A balanced weapon with a little extra luck.",
      tags: [statMod("luck", 0.12, false), onKillEffect("dropCoin", 0.12, 0, 1), economyMod("doubleCoinChance", 1, 0.12, 0)], tier: 1,
    },
    {
      id: "rollingpin", name: "Rolling Pin", price: 23, icon: "tools/rollingpin",
      description: "Fast swings with a little extra reach.",
      tags: [statMod("attackSpeed", 1.12, true), projectileMod("sizeScale", 1.1, 1, 0)], tier: 1,
    },
    {
      id: "baseball_bat", name: "Baseball Bat", price: 26, icon: "shop_items/bat",
      description: "Charged-up swings hit hard and can stun enemies.", tags: [], tier: 2,
      hooks: {
        onAttack({ attack }) { attack.damage *= 1.15; attack.knock = Math.max(attack.knock || 0, 300); },
        onHit({ item, enemy, source }) {
          if (item.id === "baseball_bat" && source === "melee" && Math.random() < 0.1) {
            enemy.stun = Math.max(enemy.stun || 0, 3);
            enemy.state = "recover";
            enemy.t = Math.max(enemy.t || 0, 3);
          }
        },
      },
    },
    {
      id: "faulty_laser_cannon", name: "Faulty Laser Cannon", price: 48, icon: "shop_items/lasercannon",
      description: "An unpredictable, high-recoil cannon that fires a huge, piercing laser across the store.", tags: [], tier: 4,
    },
    {
      id: "beenades", name: "Beenades", price: 32, icon: "shop_items/beenade",
      description: "Lob a grenade that releases angry bees. Bees chase enemies, sting once, and poison them for five seconds.", tags: [], tier: 3,
    },
    {
      id: "firecrackers", name: "Firecrackers", price: 28, icon: "shop_items/firecrackers",
      description: "Fast, short-range explosive shots that can lightly burn enemies.", tags: [], tier: 3,
    },
    {
      id: "BOOLESWORD", name: "BOOLESWORD", price: 50, icon: "shop_items/BOOLESWORD",
      description: "A massive, devastating sword. It swings quickly while the other weapon slot is empty, but becomes very slow when paired.", tags: [], tier: 4,
    },
    {
      id: "stick", name: "Stick", price: 16, icon: "shop_items/stick",
      description: "A weak but very fast long-range jab. Deals 3 damage at 21 damage per second without a swoosh.", tags: [], tier: 1,
    },
    {
      id: "bag_of_coins", name: "Bag of Coins", price: 40, icon: "shop_items/coinbag",
      description: "Melee hits have a 40% chance to earn a coin. Its break chance starts at 0.5%, rises by 0.5% after each hit and 2% whenever George is hurt; breaking grants $10.", tags: [], tier: 3,
      hooks: { onHit: bagCoinHit, onDamageTaken: bagCoinDamageTaken },
    },
  ],
  passives: [
    {
      id: "breakfast", name: "Breakfast", price: 15, icon: "shop_items/breakfast",
      description: "A good start to the day: a small damage and maximum-health boost.",
      tags: [statMod("damage", 1.06, true), statMod("maxHp", 3, false)], tier: 1,
    },
    {
      id: "lunch", name: "Lunch", price: 15, icon: "shop_items/lunch",
      description: "A filling meal that slightly improves movement and attack speed.",
      tags: [statMod("moveSpeed", 1.05, true), statMod("attackSpeed", 1.05, true)], tier: 1,
    },
    {
      id: "dinner", name: "Dinner", price: 15, icon: "shop_items/dinner",
      description: "A hearty meal that slightly improves damage and defence.",
      tags: [statMod("damage", 1.05, true), onDamageTaken("shieldBlock", 0.08, 0, 1)], tier: 1,
    },
    {
      id: "drink", name: "Drink", price: 15, icon: "shop_items/drink",
      description: "A refreshing drink that slightly improves speed and luck.",
      tags: [statMod("moveSpeed", 1.06, true), statMod("luck", 0.08, false)], tier: 1,
    },
    {
      id: "lucky_penny", name: "Lucky Penny", price: 15, icon: "shop_items/lucky_penny",
      description: "A lucky penny that slightly improves luck and critical-hit chance.",
      tags: [statMod("luck", 0.15, false)], hooks: { onUpdate() { game.statMods.critChanceBonus = 0.001; } }, tier: 1,
    },
    {
      id: "lucky_tag", name: "Lucky Tag", price: 26, icon: "shop_items/lucky_pin",
      description: "A little luck, plus occasional shop discounts.",
      tags: [statMod("luck", 0.18, false), sales("shopItems", 8, 1, 0), economyMod("tipMultiplier", 0.08, 1, 0), { type: "shopReroll", value: 1 }], tier: 1,
    },
    {
      id: "sturdy_boots", name: "Sturdy Boots", price: 23, icon: "shop_items/sturdy_boots",
      description: "Move a little faster and shrug off a little damage.",
      tags: [statMod("moveSpeed", 1.1, true), onDamageTaken("shieldBlock", 0.18, 0, 2), economyMod("salvageBonus", 0.05, 1, 0)], tier: 2,
    },
    {
      id: "cooler_bag", name: "Cooler Bag", price: 25, icon: "shop_items/cooler_bag",
      description: "Slows food temperature changes and sometimes resists chemical exposure.",
      tags: [foodPreservation(0.65, 0.12, 0.03)], tier: 3,
    },
    {
      id: "biohazard", name: "Biohazard", price: 15, icon: "shop_items/biohazard",
      description: "Poison deals slightly increased damage, and can spread to nearby enemies when poisoned enemies are struck.", tags: [], tier: 2,
      hooks: {
        onHit({ item, enemy, applyStatusInRadius }) {
          if (item.id !== "biohazard" || enemy.poisonT <= 0) return;
          if (Math.random() < 0.16) applyStatusInRadius(enemy.x, enemy.y, 70, "poison", 4, 0.75);
        },
      },
    },
    {
      id: "roller_skates", name: "Roller Skates", price: 20, icon: "shop_items/rollerskates",
      description: "A large speed boost with much lower acceleration. At high speed, George can ram enemies without a weapon equipped.",
      tags: [statMod("moveSpeed", 1.32, true)], tier: 2,
    },
    {
      id: "rand.int()", name: "rand.int()", price: 40, icon: "shop_items/randint()",
      description: "All damage dealt to and received from enemies is randomly multiplied from 0.5× to 2×. Luck does not affect the roll.", tags: [], tier: 3,
    },
    {
      id: ">", name: ">", price: 20, icon: "shop_items/greater_than_symbol",
      description: "Above 90% health, attacks deal more damage and have larger hitboxes, but George moves slightly slower.", tags: [], tier: 2,
    },
    {
      id: "<", name: "<", price: 20, icon: "shop_items/less_than_symbol",
      description: "Below 40% health, George moves and attacks faster, but deals slightly less damage with smaller attacks and a smaller hitbox.", tags: [], tier: 2,
    },
    {
      id: "=", name: "=", price: 25, icon: "shop_items/equal_sign",
      description: "Survive at 1 HP for six seconds to recover to full health. At full health, gain a small boost to all stats.", tags: [], tier: 3,
      hooks: {
        onUpdate({ george, dt }) {
          if (george.hp <= 1) {
            game.equalSignTimer = (game.equalSignTimer || 0) + dt;
            if (game.equalSignTimer >= 6) {
              george.hp = george.maxHp || 75;
              game.equalSignTimer = 0;
              say("= restored George to full health", 2);
            }
          } else game.equalSignTimer = 0;
        },
      },
    },
    {
      id: "brontens_blessing", name: "Bronten's Blessing", price: 40, icon: "shop_items/brontens_blessing",
      description: "Nullifies the first hit George would take in every phase.", tags: [], tier: 4,
    },
  ],
  actives: [
    { id: "study_tonic", name: "Study Tonic", price: 24, icon: "shop_items/study_tonic", description: "Restore health. Recharges after defeating enemies.", chargeMode: "kills", chargeRequirement: 3, maxCharges: 1, tags: [activeTrigger("heal", 24, 0)], tier: 1 },
    { id: "church_bell", name: "Church Bell", price: 30, icon: "shop_items/church_bell", description: "Stuns nearby enemies. Recharges over time.", chargeMode: "overtime", chargeSeconds: 28, maxCharges: 1, tags: [activeTrigger("freezeEnemies", 0, 3)], tier: 2 },
    { id: "bronten_soda", name: "Bronten Soda", price: 26, icon: "shop_items/bronten_soda", description: "A short burst of speed. Recharges when a new store phase begins.", chargeMode: "storePhase", maxCharges: 1, tags: [activeTrigger("speed", 0, 6)], tier: 1 },
    {
      id: "lions_mane", name: "Lion's Mane", price: 38, icon: "shop_items/lions_mane",
      description: "Roar to damage and frighten nearby enemies.", chargeMode: "kills", chargeRequirement: 4, maxCharges: 1, tags: [], tier: 2,
      hooks: {
        onActiveUse({ george, damageEnemiesInRadius, applyStatusInRadius }) {
          damageEnemiesInRadius(george.x, george.y, 130, 18, 260);
          applyStatusInRadius(george.x, george.y, 130, "fear", 3.5, 1);
          spawnShockwave(george.x, george.y, 130, { startRadius: 14, color: "#e61919", glowColor: "#ff6b6b", lineWidth: 9, duration: 0.22 });
          shake(6);
        },
      },
    },
  ],
  slop: {
    id: "slop", name: "Slop", price: 12, icon: "items/slop",
    description: "Yum. Grants a small random stat boost and +5 max/current HP.", tags: [], tier: 0,
  },
};

export function getRegistryItem(category, id) {
  return (ITEM_REGISTRY[category] || []).find(item => item.id === id) || (id === "slop" ? ITEM_REGISTRY.slop : null);
}
