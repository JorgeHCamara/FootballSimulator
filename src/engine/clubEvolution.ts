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

export interface Expectation {
  position: number;
  domestic: number;
  continental?: number;
  relegation: number;
  qualification: number;
}

export const prestige = (cup: string) => cup === "Conference League" ? 0.5 :
  cup === "Europa League" || cup === "Sudamericana" ? 0.72 : 1;

/** Contention indices (not probabilities). Measure the gap to actual contenders
 * rather than mistaking the favourite in a small league for a continental giant. */
export function contention(ids: number[], q: (id: number) => number, competition?: string) {
  const best = Math.max(...ids.map(q));
  const scale = competition ? 6 / prestige(competition) : 4;
  return new Map(ids.map(id => [id, Math.exp((q(id) - best) / scale)]));
}

export function expectations(ids: number[], q: (id: number) => number, down: number, slots: number, field?: Map<number, number>) {
  const title = contention(ids, q);
  const sorted = [...ids].sort((a,b) => q(b) - q(a) || a - b);
  const zone = (index: number, sign: number, id: number) => {
    if (index <= 0 || index >= ids.length) return 0;
    const line = (q(sorted[index - 1]!) + q(sorted[index]!)) / 2;
    return 1 / (1 + Math.exp(sign * (line - q(id)) / 3));
  };
  return new Map(sorted.map((id, i) => [id, {
    position: i + 1, domestic: title.get(id)!, continental: field?.get(id),
    relegation: zone(ids.length - down, -1, id), qualification: zone(slots, 1, id),
  }]));
}
