import { getOvertimeLungRateMultiplier } from "./tagSystem.js";

export const OVERTIME_LUNGS_FILL_SECONDS = 30;

// Starts one Overtime phase. The phase itself (store or town) remains unchanged.
export function beginOvertime(game) {
  if (game.overtime) return false;
  game.overtime = true;
  if (game.phase === "store" || game.phase === "town") game.orderEnteredOvertime = true;
  game.overtimeElapsed = 0;
  game.lungsWater = 0;
  if (game.phase === "store") game.time = 0;
  if (game.phase === "town") game.townTime = 0;
  return true;
}

// Returns true exactly when the water reaches the top of the lungs meter.
export function updateOvertime(game, dt) {
  if (!game.overtime) return false;
  game.overtimeElapsed = (game.overtimeElapsed || 0) + dt;
  const rateMultiplier = getOvertimeLungRateMultiplier();
  const fillRate = rateMultiplier / OVERTIME_LUNGS_FILL_SECONDS;
  game.lungsWater = Math.min(1, (game.lungsWater || 0) + dt * fillRate);
  if (game.overtimeElapsed + 1e-7 >= OVERTIME_LUNGS_FILL_SECONDS / rateMultiplier) {
    game.lungsWater = 1;
  }
  return game.lungsWater >= 1;
}
