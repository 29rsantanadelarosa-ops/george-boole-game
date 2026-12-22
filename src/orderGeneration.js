import { groceries, foodRules, makeRequiredList } from "./config.js";
import { makeBooleanOrders } from "./booleanOrders.js";

const MAX_ORDER_SLOTS = 6;

function makeBooleanRequiredEntry(requirement) {
  const base = groceries.find(item => item.id === requirement.category);
  if (!base) return null;

  return {
    ...base,
    attributes: {},
    weight: null,
    requiredTemperature: (foodRules[base.id] || {}).requiredTemperature,
    displayName: requirement.label,
    booleanRequirement: requirement,
  };
}

function chooseRegularItemsToRemove(regularItems, removeCount) {
  if (removeCount <= 0) return new Set();

  const indexes = regularItems.map((_, index) => index);
  for (let i = indexes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
  }

  return new Set(indexes.slice(0, removeCount));
}

export function generateOrderList(orderNumber) {
  const regularItems = makeRequiredList();
  const booleanOrders = makeBooleanOrders(orderNumber);
  const booleanEntries = booleanOrders
    .map(makeBooleanRequiredEntry)
    .filter(Boolean);

  const removeCount = Math.max(0, regularItems.length + booleanEntries.length - MAX_ORDER_SLOTS);
  const removedIndexes = chooseRegularItemsToRemove(regularItems, removeCount);
  const keptRegularItems = regularItems.filter((_, index) => !removedIndexes.has(index));
  const required = [...keptRegularItems, ...booleanEntries].slice(0, MAX_ORDER_SLOTS);

  return { required, booleanOrders };
}
