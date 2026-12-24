import { slots } from "../../engine/continentalSlots.ts";

// An archived table earns places under the rules in force when it was played.
// My World still uses the shared allocations directly.
export const careerSlots: Record<string, number[]> = { ...slots, BSA: [7, 6] };
export const qualificationSlots = (legacy: boolean) => legacy ? slots : careerSlots;

export function continentalPlaces(code: string) {
  return careerSlots[code]?.reduce((total, count) => total + count, 0) ?? 0;
}
