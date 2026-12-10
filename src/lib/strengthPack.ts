import type { TeamStrength } from "../engine/ratings.ts";

/*
 * The cup simulator's ratings as the page sends them (issue #238): every club's attack and defence, each number as it
 * is (no rounding: the browser's simulation is worked out from exactly these), but without the key names repeated for
 * every club: three lists instead of an object of objects. unpackStrengths gives back the same object, the clubs in the
 * same order. Anything that isn't a plain attack/defence pair travels as it is.
 */

export interface PackedStrengths {
  packed: 1;
  ids: number[];
  attack: number[];
  defence: number[];
}

export type StrengthsInput = Readonly<Record<number, TeamStrength>> | PackedStrengths;

const isPlain = (s: TeamStrength) => Object.keys(s).join(",") === "attack,defence";

export function packStrengths(strengths: Readonly<Record<number, TeamStrength>>): StrengthsInput {
  const entries = Object.entries(strengths);
  if (!entries.every(([, s]) => isPlain(s))) return strengths;
  return { packed: 1, ids: entries.map(([id]) => Number(id)), attack: entries.map(([, s]) => s.attack), defence: entries.map(([, s]) => s.defence) };
}

export const isPackedStrengths = (input: StrengthsInput): input is PackedStrengths => (input as PackedStrengths).packed === 1 && Array.isArray((input as PackedStrengths).ids);

export function unpackStrengths(input: StrengthsInput): Record<number, TeamStrength> {
  if (!isPackedStrengths(input)) return input as Record<number, TeamStrength>;
  const out: Record<number, TeamStrength> = {};
  input.ids.forEach((id, i) => {
    out[id] = { attack: input.attack[i]!, defence: input.defence[i]! };
  });
  return out;
}
