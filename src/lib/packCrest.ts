/*
 * A crest as the home page's compact lists write it (src/lib/homeSim.ts's
 * SimTeam, the hero card's rows): "" for none, "=" for ESPN's crest of the
 * club's id, else its address. No other import: the hero's island uses it.
 */

/** ESPN's crest of a club, which a pack writes as "=". */
export const ESPN_CREST = (id: number) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;

/** A crest as a pack writes it (see SimTeam). */
export const packCrest = (id: number, crest: string | undefined): string => (!crest ? "" : crest === ESPN_CREST(id) ? "=" : crest);

/** A pack's crest back as an address. */
export const unpackCrest = (id: number, crest: string): string | undefined => (crest === "=" ? ESPN_CREST(id) : crest || undefined);
