export const positions = ["GK", "RB", "CB", "LB", "CDM", "CM", "RM", "LM", "CAM", "RW", "LW", "ST"] as const;
export type Position = typeof positions[number];
export type Player = [name: string, age: number, nationality: string, position: Position, ovr: number];
export type CountrySquads = Record<number, Player[]>;

// Shift all scores together, then distribute rounding and any overflow at
// the limits. Integer OVRs sum to exactly the displayed club Q × squad size.
export function fitRatings(scores: number[], quality: number): number[] {
  if (!scores.length) return [];
  if (!(quality >= 1 && quality <= 99) || !scores.every(Number.isFinite)) throw new Error("Invalid squad rating");
  const total = Math.round(quality) * scores.length;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const shift = (total - sum(scores)) / scores.length;
  const ratings = scores.map(score => Math.min(99, Math.max(1, Math.round(score + shift))));
  let left = total - sum(ratings);
  const direction = Math.sign(left);
  while (left) {
    // Prefer the player furthest from their unrounded target in this direction.
    let best = -1;
    let gap = -Infinity;
    for (const [i, rating] of ratings.entries()) {
      if (rating === (direction > 0 ? 99 : 1)) continue;
      const distance = direction * (scores[i]! + shift - rating);
      if (distance > gap) {
        best = i;
        gap = distance;
      }
    }
    ratings[best]! += direction;
    left -= direction;
  }
  return ratings;
}

export function seasonSquad(players: Player[], seasons: number, quality?: number): Player[] {
  const ratings = quality === undefined ? undefined : fitRatings(players.map(p => p[4]), quality);
  return players.map(([name, age, country, pos, ovr], i) => [name, age + seasons, country, pos, ratings?.[i] ?? ovr]);
}
