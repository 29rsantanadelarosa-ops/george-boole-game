export const VIEW_W = 960;
export const VIEW_H = 540;
export const WORLD_W = 2000;
export const WORLD_H = 1400;

// numbers to tweak while playtesting
export const DAY_LENGTH = 120;
export const START_MONEY = 60;
export const MAX_HP = 75;
export const POISON_AMOUNT = 50;
export const POISON_PERCENT = 0.05;
export const BURN_AMOUNT = 20;
export const BURN_PERCENT = 0.2;

export class Weapons {
  static basePlayerStats = Object.freeze({
    moveSpeed: 300,
    attackSpeed: 2,
    damage: 30,
    luck: 0,
  });

  static baseAttacks = {
    punch: { damage: 10, range: 52, arc: 1.6, cooldown: 0.3, knock: 120 },
  };

  static definitions = {
    hammer: {
      name: "Hammer",
      area: "cleaning",
      multipliers: { moveSpeed: 1, attackSpeed: 2 / 3, damage: 4 / 3, luck: 1 },
      range: 60, arc: 1.3, knock: 340,
    },
    pan: {
      name: "Frying Pan",
      area: "bakery",
      multipliers: { moveSpeed: 1, attackSpeed: 1, damage: 1, luck: 1 },
      range: 54, arc: 1.5, knock: 240,
    },
    rollingpin: {
      name: "Rolling Pin",
      area: null,
      multipliers: { moveSpeed: 1, attackSpeed: 1 / (2 * 0.27), damage: 2 / 3, luck: 1 },
      range: 52, arc: 1.2, knock: 140,
    },
    frozenpizza: {
      name: "Frozen Pizza", area: "frozen",
      multipliers: { moveSpeed: 1, attackSpeed: 1, damage: 1, luck: 1 },
      range: 52, arc: 1.4, knock: 200, chills: true,
    },
    baseball_bat: { name: "Baseball Bat", area: null, multipliers: { moveSpeed: 0.96, attackSpeed: 0.85, damage: 1.5, luck: 1 }, range: 78, arc: 1.05, knock: 310 },
    faulty_laser_cannon: { name: "Faulty Laser Cannon", area: null, multipliers: { moveSpeed: 0.82, attackSpeed: 0.55, damage: 2.8, luck: 1 }, range: 900, arc: 0.1, knock: 0 },
    beenades: { name: "Beenades", area: null, multipliers: { moveSpeed: 1, attackSpeed: 0.95, damage: 0.6, luck: 1 }, range: 420, arc: 0.2, knock: 0 },
    firecrackers: { name: "Firecrackers", area: null, multipliers: { moveSpeed: 1, attackSpeed: 1.5, damage: 0.55, luck: 1 }, range: 250, arc: 0.2, knock: 80 },
    BOOLESWORD: { name: "BOOLESWORD", area: null, multipliers: { moveSpeed: 0.9, attackSpeed: 1, damage: 2.1, luck: 1 }, range: 76, arc: 1.9, knock: 420 },
    stick: { name: "Stick", area: null, multipliers: { moveSpeed: 1, attackSpeed: 3.5, damage: 0.1, luck: 1 }, range: 88, arc: 0.35, knock: 35 },
    bag_of_coins: { name: "Bag of Coins", area: null, multipliers: { moveSpeed: 0.96, attackSpeed: 0.8, damage: 0.85, luck: 1 }, range: 58, arc: 1.2, knock: 140 },

    /*
    defaultWeapon: {
      name: "Weapon Name",
      area: null,
      multipliers: {
        moveSpeed: 1,
        attackSpeed: 1,
        damage: 1,
        luck: 1,
      },
      range: 50,
      arc: 1.5,
      knock: 150,
      chills: false,
    },
    */
  };

  static get(id) {
    return this.definitions[id] || null;
  }
}

export const CARRIER_MOVEMENT = {
  none: { moveSpeed: Weapons.basePlayerStats.moveSpeed, acceleration: 2800 },
  basket: { moveSpeed: 275, acceleration: 2400 },
  cart: { moveSpeed: 400, acceleration: 650 },
};

export const INVENTORY_SIZES = {
  weaponSlots: 2,
  grocerySlots: 2,
  cartSlots: 6,
  basketSlots: 3,
};


export const groceries = [
  { id: "beans", name: "Beans", price: 3, dept: "aisle",},
  { id: "eggs", name: "_Eggs", price: 5, dept: "fridge", fragile: true,},
  { id: "hotdogs", name: "Hotdogs", price: 4, dept: "freezer",},
  { id: "butter", name: "_Butter", price: 4, dept: "fridge",},
  { id: "milk", name: "_Milk", price: 4, dept: "fridge",},
  { id: "pizza", name: "Frozen_Pizza", price: 7, dept: "freezer",},
  { id: "apple", name: "_Apple_", price: 2, dept: "aisle" },
  { id: "bananas", name: "Bananas_", price: 2, dept: "aisle" },
  { id: "grapes", name: "Grapes_", price: 4, dept: "aisle" },
  { id: "steak", name: "Steak", price: 8, dept: "freezer" },
  { id: "bread", name: "Bread", price: 3, dept: "bakery" },
  { id: "chicken", name: "Chicken", price: 7, dept: "bakery" },
  { id: "chocolate", name: "Chocolate", price: 2, dept: "snacks", fragile: true },
  { id: "candy", name: "Candy", price: 2, dept: "snacks", fragile: true },
];
export const foodRules = {
  beans: {
    requiredTemperature: "lukewarm",
  },
  eggs: {
    requiredTemperature: "cold",
    random: () => ({
      color: ["brown", "white"][Math.floor(Math.random() * 2)]
    }),
    spoilAt: "hot",
  },
  hotdogs: {
    requiredTemperature: "cold",
    becomesWet: true,
    slowMelting: true,
  },
  butter: {
    requiredTemperature: "cold",
    random: () => ({
      type: ["salted", "unsalted"][Math.floor(Math.random() * 2)]
    }),
    meltsInBakery: true,
  },
  milk: {
    requiredTemperature: "cold",
    random: () => {
      const fat = Math.floor(Math.random() * 6) + 1;
      return { fat };
    },
    spoilAt: "hot",
  },
  pizza: {
    requiredTemperature: "cold",
    becomesWet: true,
    slowMelting: true,
  },
  apple: {
    requiredTemperature: "lukewarm",
    random: () => ({
      color: ["red", "green", "yellow"][Math.floor(Math.random() * 3)]
    }),
    weight: [120, 220],
  },
  bananas: {
    requiredTemperature: "lukewarm",
    weight: [100, 200],
  },
  grapes: {
    requiredTemperature: "lukewarm",
    weight: [150, 500],
  },
  steak: {
    requiredTemperature: "cold",
    spoilAt: "hot",
    becomesWet: true,
    slowMelting: true,
  },
  bread: {
    requiredTemperature: "warm",
  },
  chicken: {
    requiredTemperature: "hot",
  },
  chocolate: {
    requiredTemperature: "lukewarm",
    meltsInBakery: true,
  },
  candy: {
    requiredTemperature: "any",
    immune: true,
  },
};
//L- makes a shuffled list ofitems, takes top five and it makes them required
// Makes a shuffled list of items, takes the top five and makes them required.
export function makeRequiredList() {
  const shuffled = [...groceries].sort(() => Math.random() - 0.5);

  return shuffled.slice(0, 5).map(item => {
    const rules = foodRules[item.id] || {};
    const attributes = rules.random ? rules.random() : {};

    let displayName = item.name.replace(/ /g, "_");

    if (item.id === "eggs" && attributes.color) {
      displayName = attributes.color.charAt(0).toUpperCase() + attributes.color.slice(1) + "_Eggs";
    } else if (item.id === "butter" && attributes.type) {
      displayName = attributes.type.charAt(0).toUpperCase() + attributes.type.slice(1) + "_Butter";
    } else if (item.id === "milk" && attributes.fat !== undefined) {
      displayName = attributes.fat + "%_Milk";
    } else if (item.id === "apple" && attributes.color) {
      displayName = attributes.color.charAt(0).toUpperCase() + attributes.color.slice(1) + "_Apple";
    }

    let weight = null;

    if (rules.weight) {
      const [min, max] = rules.weight;
      weight = Math.round(min + Math.random() * (max - min));
      displayName += " " + weight + "g";
    }

    return {
  ...item,
  attributes,
  displayName,
  weight,
  requiredTemperature: rules.requiredTemperature,
};
  });
}

export const enemyKinds = {
  regular: { hp: 30, speed: 100, damage: 12, range: 40, windup: 0.5, recover: 0.5, cooldown: 1.2 },
  dumb: { hp: 20, speed: 62, damage: 8, range: 38, windup: 0.75, recover: 0.7, cooldown: 1.6 },
  thief: { hp: 20, speed: 150, damage: 6, range: 36, windup: 0.45, recover: 0.5, cooldown: 1.4 },
  basket: { hp: 40, speed: 92, damage: 12, range: 44, windup: 0.55, recover: 0.6, cooldown: 1.3 },
  cart: { hp: 50, speed: 78, damage: 16, range: 0, windup: 0.8, recover: 0.7, cooldown: 2.2 },
  split1: { hp: 15, speed: 142, damage: 7, range: 27, windup: 0.28, recover: 0.36, cooldown: 0.85 },
  split2: { hp: 9, speed: 168, damage: 5, range: 0, windup: 0, recover: 0, cooldown: 0.9 },
  smart: { hp: 34, speed: 112, damage: 12, range: 40, windup: 0.48, recover: 0.48, cooldown: 1.1 },
};

// which enemy drawings exist for each element
export const looks = {
  normal: ["regular", "dumb", "thief", "basket", "cart", "smart"],
  frozen: ["regular", "dumb", "basket", "cart", "smart"],
  candy: ["regular", "dumb", "basket", "smart"],
  flaming: ["regular", "dumb", "cart", "smart"],
  chemical: ["regular", "basket"],
};

export const zones = {
  frozen: { x: 420, y: 0, w: 1580, h: 350, element: "frozen", color: "#bfe3f4" },
  bakery: { x: 0, y: 0, w: 420, h: 350, element: "flaming", color: "#f6d7a8" },
  snacks: { x: 1600, y: 350, w: 1000, h: 600, element: "candy", color: "#f8c4e0" },
  cleaning: { x: 0, y: 450, w: 400, h: 650, element: "chemical", color: "#cbe9a8" },
  checkout: { x: 1600, y: 1100, w: 400, h: 300, element: "candy", color: "#f4cde0" },
};

// w is the drawn width, sw and sh are the solid footprint at the base of the sprite

export const propTypes = {
  shelf: { sprite: "props/shelf", w: 250, sw: 190, sh: 40 },
  freezer: { sprite: "props/freezer", w: 175, sw: 165, sh: 70 },
  fridge: { sprite: "props/fridge", w: 150, sw: 150, sh: 50 },
  checkout: { sprite: "props/checkout", w: 190, sw: 150, sh: 46 },
  bakery: { sprite: "props/bakery", w: 120, sw: 92, sh: 38 },
  oven: { sprite: "props/oven", w: 116, sw: 90, sh: 36 },
  candystand: { sprite: "props/candystand", w: 130, sw: 90, sh: 40 },
  cleaning: { sprite: "props/cleaning", w: 185, sw: 175, sh: 45 },
  cartreturn: { sprite: "props/cartreturn", w: 120, sw: 100, sh: 36 },
  door: { sprite: "props/door", w: 140, sw: 110, sh: 30 },
  boxes: { sprite: "props/boxes", w: 96, sw: 70, sh: 34 },
};
