import { groceries } from "./config.js";
import { createFoodInstance } from "./food.js";

const SUBTYPES = {
  eggs: ["white", "brown"],
  butter: ["salted", "unsalted"],
  milk: ["1%", "2%", "3%", "4%", "5%", "6%"],
  apple: ["red", "green", "yellow"],
  bananas: ["100g", "125g", "150g", "175g", "200g"],
  grapes: ["150g", "200g", "250g", "300g", "350g", "400g", "450g", "500g"],
};

const CATEGORY_NAMES = {
  eggs: "Eggs",
  butter: "Butter",
  milk: "Milk",
  apple: "Apples",
  bananas: "Bananas",
  grapes: "Grapes",
};

const OPERATORS = ["AND", "OR", "NOT", "NOR", "XOR", "NAND"];
const THREE_PLUS_ONLY_OPERATORS = new Set(["NOR", "XOR", "NAND"]);
const pick = list => list[Math.floor(Math.random() * list.length)];

export function subtypeOptions(id) {
  return [...(SUBTYPES[id] || [])];
}

export function formatSubtypeName(id, subtype) {
  if (!subtype) return "";
  if (id === "eggs") return `${subtype[0].toUpperCase()}${subtype.slice(1)}_Eggs`;
  if (id === "butter") return `${subtype[0].toUpperCase()}${subtype.slice(1)}_Butter`;
  if (id === "milk") return `${subtype}_Milk`;
  if (id === "apple") return `${subtype[0].toUpperCase()}${subtype.slice(1)}_Apple`;
  if (id === "bananas" || id === "grapes") return `${subtype}_${CATEGORY_NAMES[id]}`;
  return `${subtype}_${CATEGORY_NAMES[id] || id}`.replace(/\s+/g, "_");
}

export function getItemSubtype(item) {
  if (!item) return null;
  if (item.id === "eggs") return item.attributes?.color || null;
  if (item.id === "butter") return item.attributes?.type || null;
  if (item.id === "milk") {
    const fat = Number(item.attributes?.fat);
    return Number.isFinite(fat) ? `${fat}%` : null;
  }
  if (item.id === "apple") return item.attributes?.color || null;
  if (item.id === "bananas" || item.id === "grapes") {
    const weight = Number(item.weight);
    return Number.isFinite(weight) ? `${Math.round(weight)}g` : null;
  }
  return null;
}

export function createSubtypeItem(id, subtype) {
  const base = groceries.find(item => item.id === id);
  if (!base) return null;
  const item = createFoodInstance(base);
  if (id === "eggs") item.attributes = { ...item.attributes, color: subtype };
  if (id === "butter") item.attributes = { ...item.attributes, type: subtype };
  if (id === "milk") {
    const fat = parseInt(subtype, 10) || 2;
    item.attributes = { ...item.attributes, fat };
  }
  if (id === "apple") item.attributes = { ...item.attributes, color: subtype };
  if (id === "bananas" || id === "grapes") item.weight = parseInt(subtype, 10);

  // Apples are weighted groceries even when they are generated for a Boolean
  // color requirement. Keep the generated weight visible instead of replacing
  // the complete display name with only the color subtype.
  const subtypeName = formatSubtypeName(id, subtype);
  item.displayName = (id === "apple" && item.weight !== null && item.weight !== undefined)
    ? `${subtypeName} ${item.weight}g`
    : subtypeName;
  return item;
}

function chooseCount(orderNumber) {
  if (orderNumber === 1) return Math.random() < 0.48 ? 1 : 0;
  if (orderNumber === 2) return Math.random() < 0.78 ? (Math.random() < 0.48 ? 2 : 1) : 0;
  if (orderNumber === 3) return 1 + (Math.random() < 0.62 ? 1 : 0) + (Math.random() < 0.28 ? 1 : 0);
  return 2 + (Math.random() < 0.52 ? 1 : 0);
}

function allowedOperatorsFor(options) {
  if (options.length >= 3) return OPERATORS;
  return OPERATORS.filter(op => !THREE_PLUS_ONLY_OPERATORS.has(op));
}

function formatBooleanLabel(category, operator, subtypes) {
  const nameA = formatSubtypeName(category, subtypes[0]);
  if (operator === "NOT") return `NOT ${nameA}`;
  const nameB = formatSubtypeName(category, subtypes[1]);
  return `${nameA} ${operator} ${nameB}`;
}

export function makeBooleanOrders(orderNumber) {
  const count = Math.min(3, chooseCount(orderNumber));
  const output = [];
  const usedKeys = new Set();

  for (let i = 0; i < count; i++) {
    const availableCategories = Object.keys(SUBTYPES);
    let category = pick(availableCategories);
    let options = subtypeOptions(category);
    let operator = pick(allowedOperatorsFor(options));

    let attempts = 0;
    while (attempts++ < 20 && usedKeys.has(category + ":" + operator)) {
      category = pick(availableCategories);
      options = subtypeOptions(category);
      operator = pick(allowedOperatorsFor(options));
    }
    usedKeys.add(category + ":" + operator);

    const a = pick(options);
    const remaining = options.filter(value => value !== a);
    const b = remaining.length ? pick(remaining) : null;
    const subtypes = operator === "NOT" ? [a] : [a, b];

    output.push({
      id: `bool_${orderNumber}_${i}_${category}_${operator}`,
      category,
      categoryName: CATEGORY_NAMES[category],
      operator,
      subtypes,
      pool: options,
      label: formatBooleanLabel(category, operator, subtypes),
    });
  }

  return output;
}

export function evaluateBooleanOrder(requirement, items) {
  const matching = items.filter(item => item?.id === requirement.category);
  const present = new Set(matching.map(getItemSubtype).filter(Boolean));
  const [a, b] = requirement.subtypes;
  const hasA = present.has(a);
  const hasB = b ? present.has(b) : false;
  const hasAny = present.size > 0;

  switch (requirement.operator) {
    case "AND": return hasA && hasB;
    case "OR": return hasA || hasB;
    case "NOT": return hasAny && [...present].some(value => value !== a);
    case "NOR": return hasAny && [...present].some(value => value !== a && value !== b);
    case "XOR": return hasA !== hasB;
    case "NAND": return hasAny && !(hasA && hasB);
    default: return false;
  }
}

export function evaluateBooleanOrders(requirements, items) {
  return (requirements || []).map(requirement => ({
    requirement,
    fulfilled: evaluateBooleanOrder(requirement, items),
  }));
}

export function booleanStockRequirements(requirements) {
  const needed = new Map();
  for (const requirement of requirements || []) {
    const id = requirement.category;
    if (!needed.has(id)) needed.set(id, new Set());
    for (const subtype of requirement.pool) needed.get(id).add(subtype);
  }
  return [...needed.entries()].flatMap(([id, subtypes]) =>
    [...subtypes].map(subtype => ({ id, subtype }))
  );
}
