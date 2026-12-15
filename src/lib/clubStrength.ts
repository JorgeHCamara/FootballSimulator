/** Log-strength adjustment relative to the country's top division. */
export function historicalLift(heritage: number, relativeLevel: number): number {
  const target = -0.16 + 0.37 * heritage;
  return Math.min(0.34, Math.max(0, target - relativeLevel) * heritage);
}
