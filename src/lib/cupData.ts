import { readStoredCup, reviewedYear } from "./seasonStore.ts";
import { domesticModelOptions } from "./priors.ts";
import { cupForSeason, fixedClubs, type CupConfig, type CupRoundKey } from "../config/cups.ts";
import { LEAGUES, type CompetitionCode } from "../config/leagues.ts";
import type { RealCupTie } from "../engine/cup.ts";
import { buildCupStrengths, type FeederModel } from "../engine/cupModel.ts";
import { buildLeagueModel, type TeamStrength } from "../engine/ratings.ts";
import { realResults } from "../engine/results.ts";
import type { Fixture, Team, TeamId } from "../engine/types.ts";
import type { EspnOpenGame, EspnCalendarEntry, EspnEvent } from "./espnFacts.ts";
import { getLeagueData } from "./leagueData.ts";
import { cacheOnly, isCacheOnly } from "./cacheOnly.ts";
import { sampleCup } from "./sampleLeague.ts";
import { readsSoFar, withRequestScope } from "./requestScope.ts";

export interface CupData {
  provider?: "first-party";
  /** Every club in the competition so far, plus the clubs still to enter. */
  teams: Team[];
  /** Ties the real draw has made, with results where played. */
  real: RealCupTie[];
  /** Clubs entering in later rounds (and the first round, for sample data). */
  entrants: Partial<Record<CupRoundKey, TeamId[]>>;
  /** Placeholder kick-off per round for simulated draws. */
  roundDates: Partial<Record<CupRoundKey, string>>;
  /** Each club's league, for division tags; absent = non-league. */
  divisions: Record<TeamId, CompetitionCode>;
  /** Attack/defence of every league club on one scale (see cupModel.ts). */
  strengths: Record<TeamId, TeamStrength>;
  season: string;
  seasonKey: string;
  source: "live" | "sample";
}

const isBuildPhase = () => process.env.NEXT_PHASE === "phase-production-build";
const inflight = new Map<string, Promise<CupData>>();

/** The season being played, by its starting year (split seasons run August–May). */
export const currentSeasonYear = (cup: CupConfig, now = new Date()) =>
  cup.espn.seasons === "split" && now.getUTCMonth() < 5 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();

/** Groups a round's games into ties: one game, or the two legs between the same clubs (in date order). */
export function groupLegs(fixtures: readonly Fixture[]): Fixture[][] {
  const ties = new Map<string, Fixture[]>();
  for (const f of [...fixtures].sort((a, b) => a.utcDate.localeCompare(b.utcDate) || a.id - b.id)) {
    const key = [f.homeId, f.awayId].sort((a, b) => a - b).join("-");
    ties.set(key, [...(ties.get(key) ?? []), f]);
  }
  return [...ties.values()];
}

/** ESPN's calendar label as a round slug: "Rd of 16" → "round-of-16", "Quarterfinals" → "quarterfinals". */
export const calendarSlug = (label: string) => label.toLowerCase().replace(/^rd of/, "round of").replace(/\s+/g, "-");

/**
 * The round an event belongs to: the one whose ESPN slug is the event's season
 * slug, or, when the feed gives no slug, the one whose calendar window holds
 * the kick-off (the EFL Cup's board names the rounds in its calendar).
 * Undefined for an event of no configured round.
 */
export function eventRound<R extends { key: CupRoundKey; espnSlug: string }>(
  event: Pick<EspnEvent, "date" | "season">,
  rounds: readonly R[],
  calendar: readonly EspnCalendarEntry[] = [],
): R | undefined {
  const slug = event.season?.slug;
  if (slug) return rounds.find((round) => round.espnSlug === slug);
  const time = Date.parse(event.date);
  if (Number.isNaN(time)) return undefined;
  const entry = calendar.find((c) => Date.parse(c.startDate) <= time && time < Date.parse(c.endDate));
  return entry ? rounds.find((round) => round.espnSlug === calendarSlug(entry.label)) : undefined;
}

/** Same request sharing as getLeagueData. */
export function getCupData(cup: CupConfig): Promise<CupData> {
  // A cache-only read (src/lib/cacheOnly.ts) isn't shared: a page joining it would get its NotCached.
  if (isCacheOnly()) return loadCupData(cup);
  const pending = inflight.get(cup.code);
  if (pending) return pending;
  const promise = loadCupData(cup);
  inflight.set(cup.code, promise);
  const forget = () => {
    if (!isBuildPhase()) inflight.delete(cup.code);
  };
  promise.then(forget, () => inflight.delete(cup.code));
  return promise;
}

async function loadCupData(cup: CupConfig): Promise<CupData> {
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") return sampleCup(cup);
  return assembleCup(cup);
}

/** The clubs of each feeder league, their divisions and their ratings. */
async function loadFeeders(cup: CupConfig) {
  const feeders: FeederModel[] = [];
  const teams = new Map<TeamId, Team>();
  const divisions: Record<TeamId, CompetitionCode> = {};
  const members: Partial<Record<CompetitionCode, TeamId[]>> = {};
  const required = new Set(cup.rounds.flatMap((r) => r.entrantsFrom ?? []));
  await Promise.all(
    cup.feederLeagues.map(async (code, tier) => {
      const league = LEAGUES.find((l) => l.code === code)!;
      try {
        const data = await getLeagueData(league);
        feeders.push({ tier: cup.feederTiers?.[tier] ?? tier, model: buildLeagueModel(data.teams, data.fixtures, realResults(data.fixtures), domesticModelOptions(league, data.seasonYear, data.xg)) });
        members[code] = data.teams.map((t) => t.id);
        for (const team of data.teams) {
          teams.set(team.id, team);
          divisions[team.id] = code;
        }
      } catch (error) {
        // Without a feeder its clubs rate as non-league sides; clubs that enter
        // the cup from it can't be placed at all, so that one is required.
        if (required.has(code)) throw error;
        console.warn(`${cup.code}: ${code} unavailable, its clubs rate as non-league:`, error);
      }
    }),
  );
  return { strengths: Object.fromEntries(buildCupStrengths(feeders)), teams, divisions, members };
}

/** A cup's registered data (its draw so far, round dates and clubs), before the feeder leagues are added. */
export interface CupDraw {
  year: number;
  real: RealCupTie[];
  roundDates: Partial<Record<CupRoundKey, string>>;
  /** The registered clubs in the draw. */
  teams: Team[];
  /** Each game's ground, by fixture id, when the feed names it (a club page's fixtures, #269). Absent from a draw kept before it. */
  venues?: Record<number, string>;
  /**
   * A fixed round's games still to play whose clubs the feed hasn't both named yet, by round (#273): the club page
   * places one once earlier rounds' results decide its tie (cupGames). Absent from a draw kept before it.
   */
  open?: Partial<Record<CupRoundKey, EspnOpenGame[]>>;
}

/** Feeder leagues remain separate cache entries from the draw. */
function keptCupDraw(cup: CupConfig): Promise<CupDraw> {
  return readStoredCup(cup, reviewedYear(cup.code, currentSeasonYear(cup)));
}

export const cachedCupDraw = (cup: CupConfig): Promise<CupDraw | undefined> => cacheOnly(() => keptCupDraw(cup)).catch(() => undefined);
/**
 * The refresh job's read of a cup's kept draw (#285), as the cup's own page reads it: kept (one download) when it isn't,
 * refreshed in the background when past its keep time, returned as it is otherwise (nothing fetched). `filled`: this
 * read downloaded and kept it. Without it, a draw nobody had read on this deployment stayed out of the data cache for
 * every club page and the berths (all cache-only) until the cup's own page was rebuilt (a day). Undefined if the publication is unavailable.
 */
export const keepCupDraw = (cup: CupConfig): Promise<{ draw?: CupDraw; filled: boolean }> =>
  withRequestScope(async () => {
    const draw = await keptCupDraw(cup).catch((error: unknown) => {
      console.warn(`${cup.code}: no draw to keep:`, error);
      return undefined;
    });
    return { ...(draw ? { draw } : {}), filled: readsSoFar().writes > 0 };
  });
export const freshCupDraw = (cup: CupConfig): Promise<CupDraw | undefined> =>
  keptCupDraw(cup).catch((error: unknown) => {
    console.warn(`${cup.code}: no draw to compare:`, error);
    return undefined;
  });

/** A cup's data: its kept draw, with its feeder leagues' clubs, divisions, ratings and later entrants. */
async function assembleCup(cup: CupConfig): Promise<CupData> {
  const { year, real, roundDates, teams: drawn } = await keptCupDraw(cup);
  const feeders = await loadFeeders(cup);
  const entrants: Partial<Record<CupRoundKey, TeamId[]>> = {};
  const inCup = new Set(real.flatMap((t) => [t.homeId, t.awayId]));
  for (const round of cupForSeason(cup, year).rounds) {
    if (round.fixedTies) {
      // Fixed ties name their clubs: those the real draw hasn't listed yet enter here (PSG in the final).
      entrants[round.key] = fixedClubs(round).filter((id) => !inCup.has(id));
      continue;
    }
    if (!round.entrantsFrom) continue;
    // A round the real draw has filled takes no one else (and a past season's
    // cup mustn't take this season's league clubs).
    if (real.filter((t) => t.round === round.key).length >= round.ties) {
      entrants[round.key] = [];
      continue;
    }
    const members = round.entrantsFrom.flatMap((code) => feeders.members[code] ?? []);
    // Clubs already in the real draw (earlier rounds) don't enter again.
    entrants[round.key] = round.entrantsNotYetIn ? members.filter((id) => !inCup.has(id)) : members;
  }
  const teams = new Map(feeders.teams);
  for (const team of drawn) if (!teams.has(team.id)) teams.set(team.id, team);

  return {
    teams: [...teams.values()],
    real,
    entrants,
    roundDates,
    divisions: feeders.divisions,
    strengths: feeders.strengths,
    season: cupSeasonLabel(cup, year),
    seasonKey: `${cup.code}:${year}`,
    source: "live",
    provider: "first-party",
  };
}

/** A cup season's label as the pages show it: "2026" for a calendar year, "2026/27" for a season over two. */
export const cupSeasonLabel = (cup: Pick<CupConfig, "espn">, year: number) => (cup.espn.seasons === "split" ? `${year}/${String(year + 1).slice(2)}` : String(year));

/**
 * The cup's own draw and clubs, nothing more (#208): what a league's berths need (the finalists and the winner, by club
 * id). It's the kept draw alone (keptCupDraw), so a cache-only read of it doesn't also need the feeder leagues' data
 * (their seasons, their xG: loadFeeders), any of which can be cold on a fresh deployment while the draw is cached.
 */
export async function getCupDraw(
  cup: CupConfig,
): Promise<{ season: string; year: number; teams: Team[]; real: RealCupTie[]; venues?: Record<number, string>; open?: CupDraw["open"] }> {
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") {
    const { season, teams, real } = sampleCup(cup);
    return { season, year: currentSeasonYear(cup), teams, real };
  }
  const { year, real, teams, venues, open } = await keptCupDraw(cup);
  return { season: cupSeasonLabel(cup, year), year, teams, real, ...(venues ? { venues } : {}), ...(open ? { open } : {}) };
}
