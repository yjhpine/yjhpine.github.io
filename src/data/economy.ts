/** Tunable economy constants — values match historical hardcodes (no rebalance). */

/** Delivery credit table. */
export const DELIVERY_SUCCESS_CREDIT = 100;
export const DELIVERY_PERFECT_BONUS = 50;
export const DELIVERY_PATIENCE_BONUS = 20;
/** Patience ratio threshold for the +20 delivery bonus. */
export const DELIVERY_PATIENCE_THRESHOLD = 0.5;

export interface DeliveryCreditBreakdown {
  success: number;
  perfect: number;
  patience: number;
  total: number;
}

/**
 * Delivery credits: fail = 0.
 * Pass → success +100 and pass bonus +50; patience ≥ threshold → +20.
 */
export function computeDeliveryCredits(options: {
  passed: boolean;
  patienceRatio: number;
}): DeliveryCreditBreakdown {
  if (!options.passed) {
    return { success: 0, perfect: 0, patience: 0, total: 0 };
  }
  const success = DELIVERY_SUCCESS_CREDIT;
  const perfect = DELIVERY_PERFECT_BONUS;
  const patience = options.patienceRatio >= DELIVERY_PATIENCE_THRESHOLD ? DELIVERY_PATIENCE_BONUS : 0;
  return { success, perfect, patience, total: success + perfect + patience };
}

/** Round score max weights (sum = 100). */
export const SCORE_WEIGHTS = {
  delivery: 40,
  efficiency: 40,
  retention: 10,
  budget: 10,
} as const;

/** Inclusive lower bounds for grades by total score. */
export const GRADE_THRESHOLDS = {
  S: 90,
  A: 75,
  B: 60,
  C: 40,
} as const;

export const GRADE_CREDIT_BONUS = {
  S: 80,
  A: 50,
  B: 30,
  C: 10,
  D: 0,
} as const;

/** Extra settlement credits per successful delivery. */
export const PER_PASS_SETTLEMENT = 10;

/** Multiplier applied to settlement credits when replaying a cleared round. */
export const REPLAY_CREDIT_FACTOR = 0.5;
