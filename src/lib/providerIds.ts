import serieC from "../data/registry/serieC.json" with { type: "json" };

// Legacy ESPN numbers were adopted as permanent FootSimu IDs. Keep that
// identity mapping for existing fixtures and links. Record exceptions here
// when a provider rekeys a club. Other feeds have separate number spaces.
export function clubIdMapper(aliases: Readonly<Record<number, number>>) {
  return (raw: string | number): number => {
    const id = Number(raw);
    return aliases[id] ?? id;
  };
}

export const espnClubId = clubIdMapper({});

// Newly allocated FootSimu-only identities do not imply a supplier image.
export const FIRST_LOCAL_CLUB_ID = 900_000_000;

// The original first-party Série C file is keyed by CBF numbers.
export const serieCClubId = clubIdMapper(serieC);
export const serieCLocalId = clubIdMapper(Object.fromEntries(
  Object.entries(serieC).map(([local, id]) => [id, Number(local)]),
));
