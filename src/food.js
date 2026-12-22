import { foodRules } from "./config.js";
import { getFoodPreservation, rollChance } from "./tagSystem.js";

export function isFoodItem(item) {
  return !!item && Object.prototype.hasOwnProperty.call(foodRules, item.id);
}

export function createFoodInstance(base) {
  const rules = foodRules[base.id] || {};
  const attributes = base.attributes || (rules.random ? rules.random() : {});

  let displayName = base.name.replace(/_/g, " ");

  if (base.id === "eggs" && attributes.color) {
    displayName = attributes.color.charAt(0).toUpperCase() + attributes.color.slice(1) + "_Eggs";
  } else if (base.id === "butter" && attributes.type) {
    displayName = attributes.type.charAt(0).toUpperCase() + attributes.type.slice(1) + "_Butter";
  } else if (base.id === "milk" && attributes.fat !== undefined) {
    displayName = attributes.fat + "%_Milk";
  } else if (base.id === "apple" && attributes.color) {
    displayName = attributes.color.charAt(0).toUpperCase() + attributes.color.slice(1) + "_Apple";
  }

  let weight = base.weight ?? null;

  if (weight === null && rules.weight) {
    const [min, max] = rules.weight;
    weight = Math.round(min + Math.random() * (max - min));
  }

  if (weight !== null) {
    displayName += " " + weight + "g";
  }

  const startingTemperature =
    base.dept === "freezer" ? 0 :
    base.dept === "fridge" ? 10 :
    25;

  const originalTemperature = startingTemperature <= 10 ? "cold" : "lukewarm";

  return {
    ...base,
    attributes,
    displayName,
    weight,
    requiredTemperature: rules.requiredTemperature,
    temperature: originalTemperature,
    originalTemperature,
    temperatureLevel: startingTemperature,
    temperatureTimer: 0,
    spoilTimer: 0,
    meltTimer: 0,
    toxicTimer: 0,
    toxicImmunityChecked: false,
    toxicImmune: false,
    spoiled: false,
    softened: false,
    melted: false,
    wet: false,
    toxic: false,
  };
}

const FOOD_TEMPERATURE = {
  cold: 10,
  lukewarm: 30,
  warm: 45,
  hot: 60,
};

function updateTemperature(food, dt, zone, location) {
  const rules = foodRules[food.id] || {};

  // Candy, checkout, and chemical sections do not change food temperature.
  if (zone?.element === "candy" || zone?.element === "chemical") return;

  let target = 25;
  if (zone?.element === "frozen") target = 0;
  else if (zone?.element === "flaming") target = 75;

  // Keep the original floor/inventory rates: aisle food changes very gradually on the floor.
  const rate = location === "floor" ? (zone ? 5 : 0.15) : 1;
  const warmingMultiplier = rules.slowMelting ? 0.15 : 1;
  const preservation = getFoodPreservation();
  const difference = target - food.temperatureLevel;
  const speed = rate * warmingMultiplier * preservation.rateMultiplier;

  if (Math.abs(difference) < speed * dt) {
    food.temperatureLevel = target;
  } else {
    food.temperatureLevel += Math.sign(difference) * speed * dt;
  }

  food.temperatureTimer += dt;

  if (food.temperatureLevel <= FOOD_TEMPERATURE.cold) {
    food.temperature = "cold";
  } else if (food.temperatureLevel <= FOOD_TEMPERATURE.lukewarm) {
    food.temperature = "lukewarm";
  } else if (food.temperatureLevel <= FOOD_TEMPERATURE.warm) {
    food.temperature = "warm";
  } else {
    food.temperature = "hot";
  }
}

function updateSpoilage(food, dt) {
  const rules = foodRules[food.id] || {};

  if (rules.spoilAt === "hot" && food.temperature === "hot") {
    food.spoilTimer += dt;
    if (food.spoilTimer >= 10) food.spoiled = true;
  }
}

function updateMelting(food, dt) {
  const rules = foodRules[food.id] || {};
  if (rules.immune) return;

  if (rules.meltsInBakery) {
    if (food.temperatureLevel >= 60) {
      food.melted = true;
    } else if (food.temperatureLevel >= 35 && food.id === "butter") {
      food.softened = true;
    }
  }

  if (rules.slowMelting && food.temperature === "hot") {
    food.meltTimer += dt;
    if (food.meltTimer >= 15) food.melted = true;
  }

  if (food.melted && rules.becomesWet) food.wet = true;
}

function updateToxicity(food, dt, zone) {
  if (food.toxic) return;
  if (zone?.element !== "chemical") {
    food.toxicImmunityChecked = false;
    food.toxicImmune = false;
    return;
  }

  // Roll once when the food first enters a chemical section, not once per frame.
  if (!food.toxicImmunityChecked) {
    food.toxicImmunityChecked = true;
    const preservation = getFoodPreservation();
    food.toxicImmune = preservation.toxicImmunityChance > 0 &&
      rollChance(preservation.toxicImmunityChance, undefined, preservation.toxicLuckScaling);
  }
  if (food.toxicImmune) return;

  // Preserve the original three-second cumulative exposure threshold.
  food.toxicTimer += dt;
  if (food.toxicTimer >= 3) food.toxic = true;
}

export function updateFood(food, dt, zone, location) {
  if (!isFoodItem(food) || (food.spoiled && food.toxic)) return;

  updateToxicity(food, dt, zone);

  updateTemperature(food, dt, zone, location);
  updateSpoilage(food, dt);
  updateMelting(food, dt);
}
