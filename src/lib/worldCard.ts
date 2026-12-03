import type { SiteLocale } from "../config/leagues.ts";
import { ordinal } from "./clubText.ts";
import { COUNTRY_CUPS, COUNTRY_LEAGUES, divisionCountry, isDivision, isWorldCountry, LOWER_LEAGUE, neighbours, seasonLabelFor, type DivisionCode, type WorldCountry, type WorldCupCode } from "./worldCountries.ts";

/*
 * My World's season-summary card (issues #180 and #214): a finished season of one country, shared as a link. The
 * link holds the summary (nothing is stored): the visitor's club, its division and final place, each league's
 * champion, each cup's winner and the clubs that went up and down between every pair of divisions, all by club id in
 * the site's data (never a name, so a card can't be made for a club that isn't one: PR #196's review). The card and
 * its page name every club from the site's own list (src/lib/worldCardClub.ts); an id that isn't there is a 404.
 */

/** A league's champion; the Apertura's and the Clausura's are one each in a league decided by finals (Argentina's). */
export interface WorldChampion {
  code: DivisionCode;
  /** The club's id in the site's data; 0 for a club the site's list can't name (a new club, a cup side). */
  clubId: number;
  tournament?: "apertura" | "clausura";
}

/** A cup's winner (0: as a champion's). */
export interface WorldCupWinner {
  code: WorldCupCode;
  clubId: number;
}

/**
 * Who went up and down at one division (as the review's blocks, myWorld.ts's seasonMoves): from the division below,
 * or from the league under the pyramid for the bottom division. The clubs the site's list can name by id, and how many
 * more it can't (new clubs, cup sides): the card shows them as "+N".
 */
export interface WorldMoves {
  upper: DivisionCode;
  up: number[];
  upMore: number;
  down: number[];
  downMore: number;
}

export interface WorldSummary {
  country: WorldCountry;
  /** The season, by the year it starts. */
  year: number;
  /** The visitor's club: its id in the site's data (WorldClub.realId: ESPN's, or the CBF's for Série C), its division and final place (1-based). */
  clubId: number;
  code: DivisionCode;
  position: number;
  /** Each league's champion(s), in the pyramid's order. */
  champions: WorldChampion[];
  /** Each cup's winner, in the country's order. */
  cups: WorldCupWinner[];
  /** One block per division, top first. */
  moves: WorldMoves[];
}

/**
 * With the sample data a club's number is only unique within its league (the same number is a club in each division),
 * so a summary names the nth of the clubs sharing a number (in the world's order) as `number + n × SAMPLE_ID_STEP`
 * (src/lib/worldSummary.ts); the card finds it back (src/lib/worldCardClub.ts). The real list has no repeated id: n is 0.
 */
export const SAMPLE_ID_STEP = 1_000_000;

/** The most a summary holds (every block at its most, with six-digit ids, as base64url: about 1,100 characters). */
const CODE_MAX = 1500;
/** 3: the country's season summary (2, the visitor's club alone, and 1, its name, are 404s now). */
const VERSION = 3;
const TOURNAMENTS = ["apertura", "clausura"] as const;
const ID_MAX = 99_999_999;
const LIST_MAX = 12;

const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (code: string) => {
  const binary = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};

/**
 * The link's code: the summary as a short JSON array, base64url (works in the browser and on the server):
 * [3, country, year, club, division, place, [[league, club, tournament]…], [[cup, club]…], [[division, up, more, down, more]…]].
 */
export function encodeWorldResult(s: WorldSummary): string {
  const value = [
    VERSION,
    s.country,
    s.year,
    s.clubId,
    s.code,
    s.position,
    s.champions.map((c) => [c.code, c.clubId, c.tournament ? TOURNAMENTS.indexOf(c.tournament) + 1 : 0]),
    s.cups.map((c) => [c.code, c.clubId]),
    s.moves.map((m) => [m.upper, m.up, m.upMore, m.down, m.downMore]),
  ];
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

const isId = (v: unknown, min: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= ID_MAX;
const isIds = (v: unknown): v is number[] => Array.isArray(v) && v.length <= LIST_MAX && v.every((id) => isId(id, 1)) && new Set(v).size === v.length;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 99;

/** A code's summary, or undefined for anything that isn't one (broken, edited, incomplete, another version). */
export function decodeWorldResult(code: string): WorldSummary | undefined {
  if (!code || code.length > CODE_MAX || !/^[A-Za-z0-9_-]+$/.test(code)) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(code)));
  } catch {
    return undefined;
  }
  if (!Array.isArray(value) || value.length !== 9 || value[0] !== VERSION) return undefined;
  const [, country, year, club, division, position, champions, cups, moves] = value as unknown[];
  if (typeof country !== "string" || !isWorldCountry(country)) return undefined;
  if (!Number.isInteger(year) || (year as number) < 2026 || (year as number) > 2500) return undefined;
  // An id, never a name (a link from before, or one made up).
  if (!isId(club, 1)) return undefined;
  if (typeof division !== "string" || !isDivision(division) || divisionCountry(division) !== country) return undefined;
  if (!Number.isInteger(position) || (position as number) < 1 || (position as number) > 64) return undefined;
  const leagues = COUNTRY_LEAGUES[country];
  // Every league has its champion (two, the Apertura's and the Clausura's, or one), in the pyramid's order.
  if (!Array.isArray(champions) || champions.length < leagues.length || champions.length > 2 * leagues.length) return undefined;
  const champs: WorldChampion[] = [];
  for (const entry of champions) {
    if (!Array.isArray(entry) || entry.length !== 3) return undefined;
    const [league, id, tournament] = entry as unknown[];
    if (typeof league !== "string" || !leagues.includes(league as DivisionCode) || !isId(id, 0)) return undefined;
    if (tournament !== 0 && tournament !== 1 && tournament !== 2) return undefined;
    champs.push({ code: league as DivisionCode, clubId: id, ...(tournament ? { tournament: TOURNAMENTS[tournament - 1]! } : {}) });
  }
  const order = (c: WorldChampion) => leagues.indexOf(c.code);
  if (champs.some((c, i) => i > 0 && order(champs[i - 1]!) > order(c))) return undefined;
  for (const league of leagues) {
    const own = champs.filter((c) => c.code === league);
    if (own.length === 0 || own.length > 2) return undefined;
    // One title, or the two tournaments' in order.
    if (own.length === 1 ? own[0]!.tournament !== undefined : own[0]!.tournament !== "apertura" || own[1]!.tournament !== "clausura") return undefined;
  }
  const allowed = COUNTRY_CUPS[country];
  if (!Array.isArray(cups) || cups.length !== allowed.length) return undefined;
  const wins: WorldCupWinner[] = [];
  for (const [i, entry] of (cups as unknown[]).entries()) {
    if (!Array.isArray(entry) || entry.length !== 2 || entry[0] !== allowed[i] || !isId(entry[1], 0)) return undefined;
    wins.push({ code: allowed[i]!, clubId: entry[1] });
  }
  if (!Array.isArray(moves) || moves.length !== leagues.length) return undefined;
  const blocks: WorldMoves[] = [];
  for (const [i, entry] of (moves as unknown[]).entries()) {
    if (!Array.isArray(entry) || entry.length !== 5 || entry[0] !== leagues[i]) return undefined;
    const [upper, up, upMore, down, downMore] = entry as [DivisionCode, unknown, unknown, unknown, unknown];
    if (!isIds(up) || !isIds(down) || !isCount(upMore) || !isCount(downMore)) return undefined;
    blocks.push({ upper, up, upMore, down, downMore });
  }
  return { country, year: year as number, clubId: club, code: division, position: position as number, champions: champs, cups: wins, moves: blocks };
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/**
 * The season's headline for the visitor's club in the in-app review ("Promoted! Hull City finished 2nd in the
 * Championship and go up to the Premier League."): World's `review.*` messages.
 */
export function resultHeadline(r: { code: DivisionCode; position: number; note: "" | "C" | "P" | "W" | "O" | "R"; club: string }, locale: SiteLocale, t: Translate): string {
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

/** The visitor's club's place, as the card's line says it ("3rd in Série A", "3º na Série A"): World's league names and ordinals. */
export function resultPosition(r: Pick<WorldSummary, "code" | "position">, locale: SiteLocale, t: Translate): string {
  return t("card.position", { position: ordinal(r.position, locale), in: t(`leagues.${r.code}.in`) });
}

/** The season's label for the country ("2031/32", or "2031" in Brazil and Argentina). */
export const resultSeason = (r: Pick<WorldSummary, "country" | "year">) => seasonLabelFor([r.country], r.year);

/** The card's page and image, by language. */
export const worldCardPath = (locale: string, code: string) => `/${locale}/my-world/card/${code}`;

/** The division a movement block's lower side is: the one below, or none for the bottom division (it shows the league under the pyramid). */
export const moveLower = (upper: DivisionCode): DivisionCode | undefined => neighbours(upper).below;
