import { clubLevel, clubQuality } from "../../engine/clubQuality.ts";
import { localCrest } from "../crestImage.ts";
import { Q_MIN, Q_RANGE, STAR_BANDS, TIER_FACTOR } from "./constants.ts";

/*
 * FootSimu Career's data, as the browser reads it from the data file (src/lib/career/buildData.ts writes it, its
 * format is described there). Each club's level c is its strength on the Premier League's scale,
 * 0.5(ln attack − ln defence) + tier·ln(0.85), and Q maps it onto the players' scale (48 the weakest club, 88 the
 * strongest), so a player's OVR and a club's Q compare directly.
 */

export interface CareerLeague {
  code: string;
  name: string;
  country: string;
  flag: string;
  tier: number;
  /** League games a club plays in a season. */
  games: number;
  /** Places promoted and relegated (0 when the country has no league above or below in the data). */
  up: number;
  down: number;
  /** The table's tiebreakers after points, as letters: p points, w wins, d goal difference, f goals for. */
  tiebreakers: string;
  rho: number;
  /** Its clubs' ids, strongest first. */
  clubs: number[];
}

export interface CareerClub {
  reserveOf?: number;
  canonical?: number;
  live?: number;
  id: number;
  name: string;
  tla: string;
  /** Relative to its league's average (attack above 1 scores more, defence above 1 concedes more). */
  attack: number;
  defence: number;
  /** The crest's address, if any. */
  crest?: string;
  /** Its title chance in % at the start of the season (FootSimu's first odds snapshot), if the league has one. */
  odds?: number;
  /** Historical honours and top-flight tenure, normalised to 0–1. */
  heritage: number;
  league: string;
  /** Level on the Premier League's scale, and on the players' (48-88). */
  c: number;
  q: number;
  /** Derived for this window only. Pull sets the strongest player a buyer can attract. */
  recruitment?: { level: number; pull: number };
  /** 1-based, by level within its league. */
  rank: number;
}

export interface CareerData {
  /** Optional offline control for paired replays. Never serialized in saves. */
  clubEventMode?: import("../../engine/clubEvents.ts").EventMode;
  evolution?: import("./evolution.ts").CareerEvolution;
  /** Log-strength adjustments for the current career season only. */
  recentForm?: ReadonlyMap<number, number>;
  /** The file's content hash: a save remembers it. */
  version: string;
  leagues: CareerLeague[];
  league: Map<string, CareerLeague>;
  club: Map<number, CareerClub>;
  /** The countries, in the data's order. */
  countries: string[];
}



/** The data file's version, from its address (/career/career.<hash>.txt). */
export const versionOfUrl = (url: string) => /career\.([0-9a-f]+)\.txt$/.exec(url)?.[1] ?? "dev";

export function parseCareerData(text: string, version: string): CareerData {
  const leagues: CareerLeague[] = [];
  const club = new Map<number, CareerClub>();
  let current: CareerLeague | undefined;
  for (const line of text.split("\n")) {
    if (!line) continue;
    const f = line.split("|");
    if (f[0] === "L") {
      const [, code = "", name = "", country = "", flag = "", tier, games, up, down, tiebreakers = "p", rho] = f;
      current = { code, name, country, flag, tier: Number(tier), games: Number(games), up: Number(up), down: Number(down), tiebreakers, rho: Number(rho), clubs: [] };
      leagues.push(current);
      continue;
    }
    if (!current) continue;
    const [id, name = "", tla = "", attack, defence, crest = "", odds = "", heritage = "", quality = "", live = "", canonical = "", reserve] = f;
    const c = clubLevel(Number(attack), Number(defence), current.tier);
    const entry: CareerClub = {
      ...(reserve ? { reserveOf: Number(reserve) } : {}),
      id: Number(id), canonical: Number(canonical || id), live: Number(live) / 10,
      heritage: Number(heritage) / 100,
      name,
      tla,
      attack: Number(attack),
      defence: Number(defence),
      crest: localCrest(crest || String(id)),
      ...(odds === "" ? {} : { odds: Number(odds) }),
      league: current.code,
      c,
      q: Number(quality),
      rank: 0,
    };
    club.set(entry.id, entry);
    current.clubs.push(entry.id);
  }
  const levels = [...club.values()].map((x) => x.c);
  const min = Math.min(...levels);
  const max = Math.max(...levels);
  // Compute the scale once from the unadjusted priors so revising one
  // squad cannot rescale the rest. Preserve each club's style of play.
  const span = max - min || 1;
  for (const team of club.values()) {
    if (!team.q) {
      team.q = clubQuality(team.c, min, max);
      continue;
    }
    const level = min + (team.q - Q_MIN) * span / Q_RANGE;
    const factor = Math.exp(level - team.c);
    team.attack *= factor;
    team.defence /= factor;
    team.c = level;
  }
  for (const league of leagues) {
    league.clubs.sort((a, b) => club.get(b)!.c - club.get(a)!.c);
    league.clubs.forEach((id, i) => (club.get(id)!.rank = i + 1));
  }
  const data = { version, leagues, league: new Map(leagues.map((l) => [l.code, l])), club, countries: [...new Set(leagues.map((l) => l.country))] };
  // Some feeds count only automatic places. In Career's single tables the next
  // highest finishers fill the remaining vacancies instead of playing a playoff.
  for (const country of data.countries) {
    const ladder = countryLeagues(data, country);
    for (let i = 1; i < ladder.length; i++) {
      const upper = ladder[i - 1]!;
      const lower = ladder[i]!;
      upper.down = lower.up = Math.max(upper.down, lower.up);
    }
  }
  return data;
}

/** A club's level bars, 1-5. */
export const levelBars = (q: number) => 1 + STAR_BANDS.filter((b) => q >= b).length;

/** A country's leagues, top division first. */
export const countryLeagues = (data: CareerData, country: string) => data.leagues.filter((l) => l.country === country).sort((a, b) => a.tier - b.tier);

/** The league above or below in the same country, if the data has one. */
export function neighbourLeague(data: CareerData, code: string, direction: "up" | "down"): CareerLeague | undefined {
  const league = data.league.get(code)!;
  const ladder = countryLeagues(data, league.country);
  const i = ladder.indexOf(league);
  return ladder[direction === "up" ? i - 1 : i + 1];
}

/** A club's attack and defence in another league (its level kept: one tier is ×0.85 attack, ÷0.85 defence). */
export function strengthIn(data: CareerData, club: CareerClub, code: string): { attack: number; defence: number } {
  const shift = Math.pow(TIER_FACTOR, data.league.get(club.league)!.tier - data.league.get(code)!.tier);
  return { attack: club.attack * shift, defence: club.defence / shift };
}

/** Keep the final table intact. Promotion slots pass to the next eligible club. */
export function promotionPlaces(data: CareerData, order: number[], places: number) {
  if (!places) return [];
  return order.filter(id => data.club.get(id)?.reserveOf === undefined).slice(0, places);
}
