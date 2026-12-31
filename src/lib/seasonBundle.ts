export function unpackSeason(text: string): { season: unknown; overrides: unknown } {
  const pair = JSON.parse(text);
  if (!pair?.season || !pair?.overrides) throw new Error("Incomplete season publication");
  return { season: pair.season, overrides: pair.overrides };
}
