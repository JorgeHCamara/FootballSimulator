import { badgeId } from "../crestImage.ts";
import { careerClubId, clubById, registryId } from "../clubRegistry.ts";
import { clubHistory } from "../clubHistory.ts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LEAGUES, gamesPerTeam, type LeagueConfig, type Zone } from "../../config/leagues.ts";
import PRIORS from "../../data/priors/2026.ts";
import { leagueClubs } from "../siteSearchIndex.ts";
import { CAREER_TIERS } from "./leagueTiers.ts";

// Canonical senior club IDs for the reserve teams in the playable pyramid.
const reserveParents = new Map([
  [20983, 89], [131858, 85], // Real Sociedad, Celta
  [9983, 148], [18278, 153], [18748, 140], [10597, 139], // PSV, Utrecht, AZ, Ajax
]);

/*
 * FootSimu Career's data file (issue #267), built once per build by scripts/build-career-data.ts into
 * public/career/career.<hash>.txt: a static file the CDN keeps for a year, fetched by the browser only when a game
 * starts (src/lib/career/data.ts reads it). Never in a page's HTML or RSC data, and no route or function.
 *
 * Committed inputs only, refreshed at build time including bounded form from frozen drift fixtures:
 * - the clubs: the registry season memberships,
 *   as the header search has them (leagueClubs), always the real ones, even in a sample build;
 * - their strengths: the season's priors (src/data/priors/2026.ts), relative to their league's average; a club with
 *   none (the first-party leagues) starts at its league's average;
 * - the opening title odds: each league's first odds snapshot of its newest season (src/data/snapshots/<code>.json).
 *
 * The format, a line each:
 *   L|code|name|country|flag|tier|games|up|down|tiebreakers|rho
 *   id|short name|code|attack|defence|crest|title odds|historical strength (0-100)|optional Career Q|form (tenths of Q)|canonical ID if different|senior club ID (0 for unlinked reserves)
 * a league's line followed by its clubs'. `up` and `down`: the places promoted and relegated when the country has a
 * league above or below in the file (0 otherwise). `tiebreakers`: the table's own (p points, w wins, d goal
 * difference, f goals for), in order. `crest`: empty for the club's own badge, otherwise its badge ID or 0 for none.
 * `title odds`: the chance in %, one decimal, when the snapshot has one.
 */

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../data");

const TIEBREAKERS: Record<string, string> = { points: "p", wins: "w", goalDifference: "d", goalsFor: "f" };

/** The domestic leagues, in the site's order. */
export const careerLeagues = (): LeagueConfig[] => LEAGUES.filter((l) => !l.continental && !l.estadual);

/** The places of a league's zones of these kinds (a season's tables and, for tournament leagues, the annual one). */
function places(league: LeagueConfig, kinds: readonly Zone["kind"][]): number {
  const zones = [...league.zones, ...(league.annual?.zones ?? [])].filter((z) => kinds.includes(z.kind));
  return zones.reduce((n, z) => n + z.to - z.from + 1, 0);
}

/** Places promoted: direct promotion, or half a play-off's places when the league has no direct ones (Série C's 4 of 8). */
function promoted(league: LeagueConfig): number {
  const direct = places(league, ["promotion", "promotionFinal", "promotionContention"]);
  return direct || Math.ceil(places(league, ["promotionPlayoff"]) / 2);
}

/**
 * League games a club plays in a career season: a tournament league (an annual table) plays two tournaments a year,
 * and a league whose table is a single round robin (Liga MX's Apertura, Série C's first phase) plays it twice.
 */
export function careerGames(league: LeagueConfig): number {
  const games = gamesPerTeam(league) * (league.annual ? 2 : 1);
  return games < league.teams ? games * 2 : games;
}

/** Each club's title chance in the league's first snapshot of its newest season, by id (none when it has no title race). */
export function openingTitleOdds(code: string): Map<number, number> {
  const odds = new Map<number, number>();
  const file = join(DATA_DIR, "snapshots", `${code}.json`);
  if (!existsSync(file)) return odds;
  const { seasons } = JSON.parse(readFileSync(file, "utf8")) as { seasons: Record<string, { snapshots: { round: number; teams: Record<string, { chances?: { title?: number } }> }[] }> };
  const keys = Object.keys(seasons);
  const snapshots = keys.length ? seasons[keys[keys.length - 1]!]!.snapshots : [];
  const first = [...snapshots].sort((a, b) => a.round - b.round)[0];
  for (const [id, team] of Object.entries(first?.teams ?? {})) if (team.chances?.title !== undefined) odds.set(Number(id), team.chances.title);
  return odds;
}

const num = (x: number, digits: number) => String(Number(x.toFixed(digits)));

/** Shrink goal difference against the prior with 18 games of evidence.
 * Keep separate from preseason quality and never use live table position. */
function form(code: string) {
  const file = join(DATA_DIR, "drift", code + ".json");
  const rows = new Map<number, { games: number; margin: number }>();
  if (existsSync(file)) {
    const fixtures: import("../../engine/types.ts").Fixture[] = JSON.parse(readFileSync(file, "utf8")).input?.fixtures ?? [];
    for (const f of fixtures) {
      if (!f.result) continue;
      for (const id of [f.homeId, f.awayId]) {
        const row = rows.get(id) ?? { games: 0, margin: 0 };
        row.games++;
        row.margin += (id === f.homeId ? 1 : -1) * (f.result.home - f.result.away);
        rows.set(id, row);
      }
    }
  }
  return (id: number, attack: number, defence: number) => {
    const row = rows.get(id);
    if (!row) return "";
    const residual = row.margin - 1.35 * (attack - defence) * row.games;
    return Math.round(Math.max(-20, Math.min(20, 40 * residual / (18 + row.games)))) || "";
  };
}

/** The data file's text. */
export function buildCareerData(): string {
  const leagues = careerLeagues();
  const history = clubHistory(leagues);
  const lines: string[] = [];
  const seen = new Set<number>();
  for (const league of leagues) {
    const tier = CAREER_TIERS[league.code];
    if (!tier) throw new Error(`${league.code}: no career tier (src/lib/career/leagueTiers.ts)`);
    const ladder = leagues.filter((l) => l.country === league.country).map((l) => CAREER_TIERS[l.code]!.tier);
    const up = ladder.some((t) => t < tier.tier) ? promoted(league) : 0;
    const down = ladder.some((t) => t > tier.tier) ? places(league, ["relegation"]) : 0;
    const tiebreakers = league.tiebreakers.map((t) => TIEBREAKERS[t] ?? "").join("");
    const priors = (PRIORS as Record<string, { rho?: number; clubs: Record<string, readonly [number, number]> } | undefined>)[league.code];
    const live = form(league.code);
    const odds = openingTitleOdds(league.code);
    const clubs = leagueClubs(league, false);
    if (!clubs.length) throw new Error(`${league.code}: no committed clubs`);
    const fields = [league.code, league.name, league.country, league.flag, num(tier.tier, 2), careerGames(league), up, down, tiebreakers, num(priors?.rho ?? 0, 3)];
    lines.push(`L|${fields.join("|")}`);
    for (const club of clubs) {
      const canonical = registryId(league.code, club.id);
      const id = careerClubId(league.code, club.id);
      if (seen.has(id)) throw new Error(`Duplicate Career club ${id}`);
      seen.add(id);
      const [attack, defence] = priors?.clubs[String(club.id)] ?? [1, 1];
      const badge = badgeId(club.crest);
      const crest = badge === id ? "" : String(badge ?? 0);
      const title = odds.get(club.id);
      const reserve = league.reserveTeams?.some(prefix => club.name.startsWith(prefix));
      const row = [id, club.shortName, club.tla, num(attack, 3), num(defence, 3), crest, title === undefined ? "" : num(title * 100, 1), history(canonical) || "", clubById(canonical)?.careerQuality ?? "", live(club.id, attack, defence), id === canonical ? "" : canonical, reserve ? reserveParents.get(canonical) ?? 0 : ""];
      for (const field of row) if (/[|\n]/.test(String(field))) throw new Error(`${league.code}: "${field}" can't be in the career data`);
      lines.push(row.join("|").replace(/\|+$/, ""));
    }
  }
  return lines.join("\n") + "\n";
}

/** The file's name, versioned by its contents (so the CDN and browsers keep it for a year). */
export const careerDataName = (body: string) => `career.${careerDataVersion(body)}.txt`;

/** The data's version (a save remembers the one it was played with). */
export const careerDataVersion = (body: string) => createHash("sha256").update(body).digest("hex").slice(0, 10);
