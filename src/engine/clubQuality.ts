/** One tier below the Premier League: × this on attack, ÷ on defence (src/lib/continental.ts's scale). */
export const TIER_FACTOR = 0.85;
/** Q = Q_MIN + Q_RANGE·(c − cmin)/(cmax − cmin): the weakest club 48, the strongest 88. */
export const Q_MIN = 48;
export const Q_RANGE = 40;

/** Convert division-relative scoring strengths to the Premier League scale. */
export function clubLevel(attack: number, defence: number, tier: number): number {
  return 0.5 * (Math.log(attack) - Math.log(defence)) + tier * Math.log(TIER_FACTOR);
}

/** Keep full precision. Career uses dataset bounds, My World uses fixed anchors. */
export function clubQuality(level: number, min: number, max: number): number {
  return Q_MIN + (Q_RANGE * (level - min)) / (max - min || 1);
}
