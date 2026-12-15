import { badgeId, localCrest } from "./crestImage.ts";

/** "=" refers to the club's own badge. A different ID can be needed for a league alias. */
export function packCrest(id: number, crest: string | undefined): string {
  const badge = badgeId(crest);
  return badge === id ? "=" : localCrest(crest) ?? "";
}

export const unpackCrest = (id: number, crest: string): string | undefined =>
  localCrest(crest === "=" ? String(id) : crest);
