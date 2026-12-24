import fixtureProviders from "../data/registry/fixtureProviders.json" with { type: "json" };
import serieC from "../data/registry/serieC.json" with { type: "json" };
import providers from "../data/registry/providerIds.json" with { type: "json" };

export const FIRST_LOCAL_CLUB_ID = 900_000_000;
type Provider = "espn" | "footballData" | "cbf";
type Pairs = Iterable<readonly [string | number, number]>;

// A provider can rekey a club. Multiple external IDs may point to the same
// club, but the same external ID must never select two clubs.
export function providerIndex(entries: Pairs) {
  const index = new Map<number, number>();
  for (const [raw, club] of entries) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(club) || club <= 0)
      throw new Error(`Invalid club mapping ${raw} -> ${club}`);
    if (index.has(id) && index.get(id) !== club) throw new Error(`Ambiguous club mapping for ${id}`);
    index.set(id, club);
  }
  return index;
}

const ids = {
  espn: providerIndex([...providers.espn.map(id => [id, id] as const), ...Object.entries<number>(providers.espnAliases)]),
  footballData: providerIndex(Object.entries(providers.footballData)),
  cbf: providerIndex(Object.entries(serieC)),
};

/** Strict importer lookup. An absent mapping requires review, never a name or raw-ID guess. */
export function resolveClubId(provider: Provider, raw: string | number): number | undefined {
  if (typeof raw === "string" && !/^\d+$/.test(raw)) return;
  return ids[provider].get(Number(raw));
}

// Legacy adapters keep unregistered live entrants playable until reviewed.
// Never use their pass-through behaviour to create new registry records.
export function clubIdMapper(aliases: Readonly<Record<number, number>>) {
  return (raw: string | number): number => aliases[Number(raw)] ?? Number(raw);
}
export const espnClubId = (raw: string | number) => resolveClubId("espn", raw) ?? Number(raw);
export const serieCClubId = (raw: string | number) => resolveClubId("cbf", raw) ?? Number(raw);
export const serieCLocalId = clubIdMapper(Object.fromEntries(
  Object.entries(serieC).map(([local, id]) => [id, Number(local)]),
));

// Keep the original event number when the feed replaces a postponed game.
// External requests still need the raw event number.
const espnEvents = providerIndex(Object.entries<number>(fixtureProviders.espnAliases));
const footballDataEvents = providerIndex(Object.entries<number>(fixtureProviders.footballData));
export const espnFixtureId = (id: string | number) => espnEvents.get(Number(id)) ?? Number(id);
export const footballDataFixtureId = (id: number) => footballDataEvents.get(id);
