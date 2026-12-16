import { TIER_FACTOR } from "./clubQuality.ts";

// Q and log-strength must stay invertible across dataset updates.
export const MIN_LEVEL = -0.6606032057974225;
export const MAX_LEVEL = 0.36529617471651865;
export const STEP = (MAX_LEVEL - MIN_LEVEL) / 40;
export const standard = (tier: number) => 48 + (tier * Math.log(TIER_FACTOR) - MIN_LEVEL) / STEP;
const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const rating = (x: number) => Math.round(limit(x, 1, 99) * 100) / 100;

export type Attributes = [overall: number, reputation: number, resources: number];

/** Reputation measures honours and tenure. Resources are an estimate, not financial data. */
export function starting(q: number, heritage: number, live = 0): Attributes {
  const overall = rating(q + live);
  const reputation = rating(heritage || 0.45 * q);
  return [overall, reputation, rating(0.72 * overall + 0.28 * reputation - 1)];
}

/** Preserve style (geometric mean), change the strength ratio only. */
export function strength(q: number, tier: number, style: number): [number, number] {
  const ratio = Math.exp((q - standard(tier)) * STEP);
  return [style * ratio, style / ratio];
}
