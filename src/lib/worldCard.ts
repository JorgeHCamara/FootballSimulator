import type { SiteLocale } from "../config/leagues.ts";
import { ordinal } from "./clubText.ts";
import { COUNTRY_CUPS, divisionCountry, isDivision, LOWER_LEAGUE, neighbours, seasonLabelFor, type DivisionCode, type WorldCupCode } from "./worldCountries.ts";

/*
 * My World's result card (issue #180): a finished season of the visitor's club, shared as a link. The link holds the
 * result (nothing is stored): the club, by its id in the site's data (a real club, the one the visitor picked; never
 * a name, so a card can't be made for a club that isn't one: PR #196's review), its division and final place, the
 * row's note (champions, promoted, play-offs, relegated) and the cups it won. The card and its page name the club
 * from the site's own list (src/lib/worldCardClub.ts); an id that isn't there is a 404.
 */

/** A row's note in a finished season's table (as myWorld.ts's RowNote). */
type Note = "" | "C" | "P" | "W" | "O" | "R";
const NOTES: readonly Note[] = ["", "C", "P", "W", "O", "R"];

export interface WorldResult {
  /** The club's id in the site's data (WorldClub.realId: ESPN's, or the CBF's for Série C). */
  clubId: number;
  code: DivisionCode;
  /** Its final place, 1-based. */
  position: number;
  note: Note;
  /** The season, by the year it starts. */
  year: number;
  /** The cups it won that season, in the country's order. */
  cups: WorldCupCode[];
}

const CODE_MAX = 200;
/** 2: the club by id (1, the first links, named it: they're 404s now). */
const VERSION = 2;

const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (code: string) => {
  const binary = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};

/** The link's code: the result as a short JSON array, base64url (works in the browser and on the server). */
export function encodeWorldResult(r: WorldResult): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify([VERSION, r.clubId, r.code, r.position, r.note, r.year, r.cups])));
}

/** A code's result, or undefined for anything that isn't one (broken, edited, another version). */
export function decodeWorldResult(code: string): WorldResult | undefined {
  if (!code || code.length > CODE_MAX || !/^[A-Za-z0-9_-]+$/.test(code)) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(code)));
  } catch {
    return undefined;
  }
  if (!Array.isArray(value) || value.length !== 7 || value[0] !== VERSION) return undefined;
  const [, club, division, position, note, year, cups] = value as unknown[];
  // An id, never a name (a link from before, or one made up).
  if (!Number.isInteger(club) || (club as number) < 1 || (club as number) > 99_999_999) return undefined;
  if (typeof division !== "string" || !isDivision(division)) return undefined;
  if (!Number.isInteger(position) || (position as number) < 1 || (position as number) > 64) return undefined;
  if (typeof note !== "string" || !NOTES.includes(note as Note)) return undefined;
  if (!Number.isInteger(year) || (year as number) < 2026 || (year as number) > 2500) return undefined;
  const allowed = COUNTRY_CUPS[divisionCountry(division)];
  if (!Array.isArray(cups) || cups.some((c) => !allowed.includes(c as WorldCupCode)) || new Set(cups).size !== cups.length) return undefined;
  return { clubId: club as number, code: division, position: position as number, note: note as Note, year: year as number, cups: allowed.filter((c) => (cups as string[]).includes(c)) };
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/**
 * The season's headline for the club, as the review says it ("Promoted! Hull City finished 2nd in the Championship
 * and go up to the Premier League."): World's `review.*` messages, from the result alone.
 */
export function resultHeadline(r: Pick<WorldResult, "code" | "position" | "note"> & { club: string }, locale: SiteLocale, t: Translate): string {
  const { note } = r;
  const next = neighbours(r.code);
  const country = divisionCountry(r.code);
  const values = {
    club: r.club,
    position: ordinal(r.position, locale),
    league: t(`leagues.${r.code}.the`),
    in: t(`leagues.${r.code}.in`),
    to: next.above && (note === "C" || note === "P" || note === "W") ? t(`leagues.${next.above}.the`) : note === "R" && next.below ? t(`leagues.${next.below}.the`) : "",
    lower: t(`leagues.${LOWER_LEAGUE[country]}.the`),
    back: t(`leagues.${r.code}.name`),
  };
  const key = note === "C" ? (next.above ? "CUp" : "C") : note === "P" || note === "W" || note === "O" ? note : note === "R" ? (next.below ? "R" : "out") : "stay";
  return t(`review.${key}`, key === "W" ? { ...values, league: t(`leagues.${r.code}.name`) } : values);
}

/** The season's label for the club's country ("2031/32", or "2031" in Brazil and Argentina). */
export const resultSeason = (r: Pick<WorldResult, "code" | "year">) => seasonLabelFor([divisionCountry(r.code)], r.year);

/** The card's page and image, by language. */
export const worldCardPath = (locale: string, code: string) => `/${locale}/my-world/card/${code}`;
