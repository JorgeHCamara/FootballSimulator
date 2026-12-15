import { clubHistory } from "../clubHistory.ts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LEAGUES, gamesPerTeam, type LeagueConfig, type Zone } from "../../config/leagues.ts";
import PRIORS from "../../data/priors/2026.ts";
import { leagueClubs } from "../siteSearchIndex.ts";
import { CAREER_TIERS } from "./leagueTiers.ts";

/*
 * FootSimu Career's data file (issue #267), built once per build by scripts/build-career-data.ts into
 * public/career/career.<hash>.txt: a static file the CDN keeps for a year, fetched by the browser only when a game
 * starts (src/lib/career/data.ts reads it). Never in a page's HTML or RSC data, and no route or function.
 *
 * Only committed files, and only what doesn't move with the daily odds snapshots, so the file (and its hash) stays the
 * same all season:
 * - the clubs: each league's committed copy (src/data/drift/<code>.json's input.teams, the first-party leagues' season),
 *   as the header search has them (leagueClubs), always the real ones, even in a sample build;
 * - their strengths: the season's priors (src/data/priors/2026.ts), relative to their league's average; a club with
 *   none (the first-party leagues) starts at its league's average;
 * - the opening title odds: each league's first odds snapshot of its newest season (src/data/snapshots/<code>.json).
 *
 * The format, a line each:
 *   L|code|name|country|flag|tier|games|up|down|tiebreakers|rho
 *   id|short name|code|attack|defence|crest|title odds|historical strength (0-100)|optional Career Q
 * a league's line followed by its clubs'. `up` and `down`: the places promoted and relegated when the country has a
 * league above or below in the file (0 otherwise). `tiebreakers`: the table's own (p points, w wins, d goal
 * difference, f goals for), in order. `crest`: empty for ESPN's crest of the club's own id, else ESPN's number or the
 * site's own file. `title odds`: the chance in %, one decimal, when the snapshot has one.
 */

// Editorial starting ratings for 2026, keyed by club ID. Review with the
// next season's priors. These reflect sustained squad depth where one
// season's scoring and conceding rates give a misleading recruitment level.
const STARTING_QUALITY: Readonly<Record<number, number>> = {
  364: 83.5, // Liverpool
  363: 80.5, // Chelsea
  367: 77.5, // Tottenham
  361: 76, // Newcastle
  124: 83, // Dortmund
  131: 80, // Leverkusen
  11420: 79, // RB Leipzig
  2572: 75, // Como
  111: 81, // Juventus
  103: 80, // Milan
  114: 80, // Napoli
  160: 86, // PSG
  175: 75, // Lens
  176: 77, // Marseille
  174: 76, // Monaco
  5807: 75, // Union Saint-Gilloise

  // La Liga
  86: 87, // Real Madrid
  1068: 81, // Atlético Madrid
  93: 77, // Athletic Bilbao
  89: 76, // Real Sociedad
  243: 73, // Sevilla
  94: 73, // Valencia

  // Primeira Liga
  2250: 80, // Sporting
  437: 80, // Porto
  1929: 80, // Benfica
  2994: 76, // Braga
  5309: 71, // Vitória de Guimarães
  12698: 69, // Famalicão
  3699: 68, // Gil Vicente
  3822: 65, // Rio Ave

  // Eredivisie
  148: 79, // PSV
  142: 77, // Feyenoord
  139: 77, // Ajax
  140: 74, // AZ Alkmaar
  147: 70, // NEC
  151: 66, // Sparta Rotterdam
  156: 63, // Willem II

  // Liga Profesional
  16: 78, // River Plate
  15: 75, // Racing Club
  17: 73, // Rosario Central
  3: 72, // Argentinos Juniors
  8: 73, // Estudiantes
  12: 71, // Lanús
  18: 71, // San Lorenzo
  21: 71, // Vélez
  19: 70, // Talleres
  14: 68, // Newell's
  17702: 65, // Riestra

  // Brasileirão
  2029: 80, // Palmeiras
  3445: 74, // Fluminense
  7632: 74, // Atlético-MG
  2026: 73, // São Paulo
  874: 73, // Corinthians
  6273: 72, // Grêmio
  1936: 72, // Internacional
  9967: 72, // Bahia
  2674: 70, // Santos
  3458: 70, // Athletico-PR
  3454: 69, // Vasco
  9169: 68, // Mirassol
};

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../data");
const ESPN_CREST = /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/soccer\/500\/(\d+)\.png$/;
const TIEBREAKERS: Record<string, string> = { points: "p", wins: "w", goalDifference: "d", goalsFor: "f" };

/** The domestic leagues, in the site's order. */
export const careerLeagues = (): LeagueConfig[] => LEAGUES.filter((l) => !l.continental);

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
    const odds = openingTitleOdds(league.code);
    const clubs = leagueClubs(league, false).filter((c) => !seen.has(c.id) && seen.add(c.id));
    if (!clubs.length) throw new Error(`${league.code}: no committed clubs`);
    const fields = [league.code, league.name, league.country, league.flag, num(tier.tier, 2), careerGames(league), up, down, tiebreakers, num(priors?.rho ?? 0, 3)];
    lines.push(`L|${fields.join("|")}`);
    for (const club of clubs) {
      const [attack, defence] = priors?.clubs[String(club.id)] ?? [1, 1];
      const espn = club.crest ? ESPN_CREST.exec(club.crest)?.[1] : undefined;
      const crest = espn === String(club.id) ? "" : (espn ?? club.crest ?? "");
      const title = odds.get(club.id);
      const row = [club.id, club.shortName, club.tla, num(attack, 3), num(defence, 3), crest, title === undefined ? "" : num(title * 100, 1), history(club.id) || "", STARTING_QUALITY[club.id] ?? ""];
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
