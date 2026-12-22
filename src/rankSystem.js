// Rank thresholds and run averaging live here so scoring rules stay independent
// from the payout calculation and the visual rank animation.
export const P_SCORE_THRESHOLD = 1100;
export const S_PLUS_SCORE_THRESHOLD = 920;

export const RANK_VALUES = Object.freeze({
  D: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
  "S+": 5,
  P: 6,
});

// Final-run rank thresholds are applied to the average numeric order score.
// P remains a special flawless-run rank and is not awarded from score alone.
export const RUN_SCORE_THRESHOLDS = Object.freeze({
  C: 180,
  B: 360,
  A: 570,
  S: 780,
  "S+": S_PLUS_SCORE_THRESHOLD,
});

export function calculateOrderRank(total, bonuses, orderState = {}) {
  const allBooleanRequirements = (bonuses.booleanResults || []).every(row => row.fulfilled);
  const allExtraRequirements = bonuses.completeAccuracy === true &&
    bonuses.totalMissingItems === 0 && allBooleanRequirements;
  const noOvertime = orderState.enteredOvertime !== true;
  const noDamage = !(Number(orderState.damageTaken) > 0);

  // P is deliberately above the current S+ score threshold and requires a
  // flawless, clean-time, no-damage delivery for this individual order.
  if (orderState.won === true && total >= P_SCORE_THRESHOLD && allExtraRequirements && noOvertime && noDamage) {
    return "P";
  }

  let rank = "D";
  if (total >= RUN_SCORE_THRESHOLDS.C) rank = "C";
  if (total >= RUN_SCORE_THRESHOLDS.B) rank = "B";
  if (total >= RUN_SCORE_THRESHOLDS.A) rank = "A";
  if (bonuses.totalMissingItems === 0 && total >= RUN_SCORE_THRESHOLDS.S) rank = "S";
  if (bonuses.completeAccuracy && total >= RUN_SCORE_THRESHOLDS["S+"]) rank = "S+";
  return rank;
}

export function calculateFinalRunRank(orderRanks) {
  const entries = [...(orderRanks || [])].sort((a, b) => a.order - b.order);
  if (!entries.length) {
    return { finalRank: "D", averageScore: 0, allPerfect: false, entries };
  }

  const scores = entries.map(entry => Number(entry.total) || 0);
  const averageScore = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const allPerfect = entries.length === 4 && entries.every(entry => entry.rank === "P");
  const allOrdersComplete = entries.every(entry => entry.totalMissingItems === 0);
  const allOrdersAccurate = entries.every(entry => entry.completeAccuracy === true);

  if (allPerfect) return { finalRank: "P", averageScore, allPerfect, entries };

  // The average numeric score selects the final rank. Preserve the existing
  // completeness gates for S and S+, and reserve P for four perfect orders.
  let finalRank = "D";
  if (averageScore >= RUN_SCORE_THRESHOLDS.C) finalRank = "C";
  if (averageScore >= RUN_SCORE_THRESHOLDS.B) finalRank = "B";
  if (averageScore >= RUN_SCORE_THRESHOLDS.A) finalRank = "A";
  if (allOrdersComplete && averageScore >= RUN_SCORE_THRESHOLDS.S) finalRank = "S";
  if (allOrdersAccurate && averageScore >= RUN_SCORE_THRESHOLDS["S+"]) finalRank = "S+";

  return { finalRank, averageScore, allPerfect, entries };
}
