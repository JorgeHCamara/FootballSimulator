import { firstPartyData, firstPartySeason } from "./firstParty.ts";
import { readFileSync } from "node:fs";
import { parseCareerData, versionOfUrl } from "./career/data.ts";
import { LEAGUES } from "../config/leagues.ts";
import { registryId } from "./clubRegistry.ts";
import { clubHistory } from "./clubHistory.ts";
import { unstable_cache } from "next/cache.js";
import { outlookSetup } from "./clubOutlook.ts";
import { currentSeasonYear as cupSeasonYear, getCupData, loadEspnCupDraw, type CupData } from "./cupData.ts";
import { espnDataKey } from "./dataCacheKey.ts";
import { WORLD_COUNTRIES, COUNTRY_LEAGUES, CALENDAR_YEAR, cupCountry, type WorldCountry } from "./worldCountries.ts";
import { getLeagueData, getPastSeasonData, leagueDataKeepSeconds, type LeagueData } from "./leagueData.ts";
import { divisionConfig, divisionTeams, isDivision, WORLD_LEAGUES, type DivisionCode, type StartCup, type StartLeague, type StartPack, type WorldGame, type WorldPlayoffGame } from "./myWorld.ts";
import { cupConfig, WORLD_CUPS, type WorldCupCode, type WorldCupTie } from "./worldCups.ts";
import { isZoneDivision, TOURNAMENT_ROUNDS } from "./worldZones.ts";
import type { Fixture } from "../engine/types.ts";
import { countRead } from "./requestScope.ts";

/**
 * What a new world starts from (on the server): every country's leagues' live
 * data (clubs, results so far, the games left, deductions, any play-off games
 * played) and the same ratings the site's season odds use (the outlook's
 * model), and every cup's (their clubs, the draw so far with its results, the
 * clubs entering later). A league or cup whose data doesn't load is listed in
 * `missing`: its country can't start a new world then, but a saved one still
 * plays (it needs nothing live).
 */
export async function worldStartPack(): Promise<StartPack> {
  const leagues: StartLeague[] = [];
  const realIds = new Map<number, number>();
  const cups: StartCup[] = [];
  const missing: (DivisionCode | WorldCupCode)[] = [];
  const loadCup = async (code: WorldCupCode) => {
    try {
      cups.push(await keptStartCup(code));
    } catch (error) {
      console.warn(`my world: no ${code} data:`, error instanceof Error ? error.message : error);
      missing.push(code);
    }
  };
  await Promise.all([
    ...WORLD_CUPS.map(loadCup),
    ...WORLD_COUNTRIES.map(async (country) => {
      for (const { code, league, live } of await countryStart(country)) {
        if (!league) {
          missing.push(code);
          continue;
        }
        leagues.push(league);
        // Only selected clubs get history and career seeds. Sample IDs repeat across leagues.
        if (live) for (const team of league.teams) realIds.set(team.id, registryId(code, team.id));
      }
    }),
  ]);
  // A January cup draw can already be a season ahead of the pyramid.
  // Map the previous draw to that season's clubs, before promotion/relegation.
  await Promise.all(cups.map(async (cup, index) => {
    const country = cupCountry(cup.code);
    if (!CALENDAR_YEAR.includes(country) || process.env.FOOTSIMU_SAMPLE_DATA === "1") return;
    const domestic = leagues.filter(l => COUNTRY_LEAGUES[country].includes(l.code));
    const year = domestic[0]?.year;
    if (!year || cup.year <= year) return;
    try {
      const draw = await loadEspnCupDraw(cupConfig(cup.code), undefined, year);
      const divisions = Object.fromEntries(domestic.flatMap(l => l.teams.map(t => [t.id, l.code])));
      cups[index] = packCup(cup.code, year, { ...draw, divisions, entrants: {} });
    } catch (error) {
      console.warn(`my world: no ${cup.code} draw for ${year}`, error);
    }
  }));
  const order: readonly string[] = [...WORLD_LEAGUES, ...WORLD_CUPS];
  leagues.sort((a, b) => WORLD_LEAGUES.indexOf(a.code) - WORLD_LEAGUES.indexOf(b.code));
  cups.sort((a, b) => WORLD_CUPS.indexOf(a.code) - WORLD_CUPS.indexOf(b.code));
  missing.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const history = clubHistory(LEAGUES.filter(l => !l.continental && !l.estadual));
  const heritage: Record<number, number> = {};
  for (const [id, canonical] of realIds) {
    const value = history(canonical);
    if (value) heritage[id] = value;
  }
  // The same content-addressed build artifact as Career, never a runtime request.
  const url = process.env.NEXT_PUBLIC_CAREER_DATA;
  if (!url || !realIds.size) return { leagues, cups, missing, heritage };
  const data = parseCareerData(readFileSync(/* turbopackIgnore: true */ process.cwd() + "/public" + url, "utf8"), versionOfUrl(url));
  const byId = new Map([...data.club.values()].map(c => [c.canonical ?? c.id, c]));
  const seeds: NonNullable<StartPack["seeds"]> = {};
  for (const [id, canonical] of realIds) {
    const c = byId.get(canonical);
    if (c) seeds[id] = [Math.round(c.q * 100) / 100, c.live ?? 0];
  }
  return { leagues, cups, missing, heritage, seeds, dataset: data.version };
}

/** Resolve each calendar-year pyramid independently. A new feed can still
 * lack a tournament, zones or clubs, so validate before choosing the year. */
export async function countryStart(
  country: WorldCountry,
  current = getLeagueData,
  past = getPastSeasonData,
  sample = process.env.FOOTSIMU_SAMPLE_DATA === "1",
) {
  const calendar = CALENDAR_YEAR.includes(country) && !sample;
  async function load(code: DivisionCode, year?: number) {
    const config = divisionConfig(code);
    try {
      const data = year === undefined ? await current(config)
        : config.firstParty && firstPartySeason(config, year)
          ? firstPartyData({ ...config, firstParty: { ...config.firstParty, season: year } })
          : await past(config, year);
      if (!data || (calendar && (data.source !== "live" || data.unscheduled?.length))) throw new Error("no real schedule");
      const league = startLeague(code, data);
      if (year !== undefined && league.year !== year) throw new Error("wrong season");
      return { code, league, live: data.source === "live" };
    } catch (error) {
      console.warn(`my world: no ${code} ${year ?? "current"} data:`, error instanceof Error ? error.message : error);
      return { code, league: undefined, live: false };
    }
  }
  const latest = await Promise.all(COUNTRY_LEAGUES[country].map(code => load(code)));
  if (!calendar) return latest;
  // Prefer the newest season shared by the feeds. A failed or incomplete
  // current load can still have a complete previous season in the archive.
  const previous = new Date().getUTCFullYear() - 1;
  const year = Math.min(...latest.map(entry => entry.league?.year ?? previous));
  return Promise.all(latest.map(entry => entry.league?.year === year ? entry : load(entry.code, year)));
}

function startLeague(code: DivisionCode, data: LeagueData): StartLeague {
  const league = divisionConfig(code);
  const setup = outlookSetup(league, data);
  // The season's year: "2026", "2026/27", or a tournament's ("Clausura 2026").
  const year = data.seasonYear ?? Number(/\d{4}/.exec(data.season)?.[0]);
  const playing = new Set(data.fixtures.flatMap((f) => [f.homeId, f.awayId]));
  const teams = data.teams.filter((t) => playing.has(t.id));
  if (!setup || !Number.isFinite(year) || teams.length !== divisionTeams(code, year)) throw new Error(`${code}: incomplete data`);
  const game = (f: Fixture, offset = 0): WorldGame => [f.id, f.matchday + offset, f.homeId, f.awayId, f.result?.home ?? null, f.result?.away ?? null];
  const playoffGame = (f: Fixture, stage?: number): WorldPlayoffGame => {
    const g: WorldPlayoffGame = [f.id, f.homeId, f.awayId, f.utcDate, f.result?.home ?? null, f.result?.away ?? null, f.neutral ? 1 : 0, f.penalties?.home ?? null, f.penalties?.away ?? null];
    return stage === undefined ? g : [g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], g[8], stage];
  };
  let games = data.fixtures.map((f) => game(f));
  let playoffGames = (data.postseason ?? []).map((f) => playoffGame(f));
  // The Liga Profesional: the season's two tournaments, the Clausura's rounds after the Apertura's, each with its own play-off games.
  if (code === "ARG") {
    const apertura = data.tournaments?.find((x) => x.id === "torneo-apertura");
    const clausura = data.tournaments?.find((x) => x.id === "torneo-clausura");
    if (!apertura || !clausura) throw new Error(`${code}: no Apertura and Clausura`);
    games = [...apertura.fixtures.map((f) => game(f)), ...clausura.fixtures.map((f) => game(f, TOURNAMENT_ROUNDS))];
    playoffGames = [...(apertura.postseason ?? []).map((f) => playoffGame(f, 0)), ...(clausura.postseason ?? []).map((f) => playoffGame(f, 1))];
  }
  // A zone league's zones, as ESPN's standings have them (zone A first).
  const zones = isZoneDivision(code) ? data.groups?.map((g) => g.teamIds.filter((id) => playing.has(id))) : undefined;
  if (isZoneDivision(code) && (zones?.length !== 2 || zones.flat().length !== teams.length)) throw new Error(`${code}: no zones`);
  const { model } = setup;
  return {
    code,
    year,
    teams: teams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, tla: t.tla, ...(t.crest ? { crest: t.crest } : {}) })),
    games,
    ...(data.deductions && Object.keys(data.deductions).length ? { deductions: data.deductions } : {}),
    ...(playoffGames.length ? { playoffGames } : {}),
    ...(zones ? { zones } : {}),
    model: {
      avgHomeGoals: model.avgHomeGoals,
      avgAwayGoals: model.avgAwayGoals,
      rho: model.rho ?? 0,
      strengths: Object.fromEntries(teams.map((t) => {
        const s = model.strengths.get(t.id) ?? { attack: 1, defence: 1 };
        return [t.id, [Math.round(s.attack * 1000) / 1000, Math.round(s.defence * 1000) / 1000]];
      })),
    },
  };
}

/** Outside a Next.js server or build (scripts, tests) there is no data cache: the cup is loaded on the spot. */
const noDataCache = (error: unknown) => error instanceof Error && error.message.includes("incrementalCache missing");

/**
 * A cup's start (its clubs, the draw so far, the clubs entering later), kept
 * in the data cache as long as the leagues' data (leagueDataKeepSeconds: six
 * hours while /api/revalidate/leagues brings new results in, an hour
 * without), so My World's page is rebuilt as rarely as the league pages. The
 * cup's own pages follow its draw (cupKeepSeconds: a day with the job, which expires `cup:{code}` for both). Inside the cached function the
 * cup's requests skip the cache (Next treats them as no-store there), so each
 * stored start is fresh. A cup that fails isn't stored: it's tried again on
 * the next build of the page.
 */
async function keptStartCup(code: WorldCupCode): Promise<StartCup> {
  const load = () => startCup(code);
  try {
    // Keyed like the cups' own data (src/lib/dataCacheKey.ts): a parser change or another environment never reads it.
    const cup = cupConfig(code);
    countRead("world-start-cup");
    return await unstable_cache(load, espnDataKey("world-start-cup", code, `current-${cupSeasonYear(cup)}`, cup), { tags: [`cup:${cup.code}`], revalidate: leagueDataKeepSeconds() })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
}

/** A cup's start from its live data; throws when it can't be loaded. */
async function startCup(code: WorldCupCode): Promise<StartCup> {
  const data = await getCupData(cupConfig(code));
  const year = Number.parseInt(data.season, 10);
  if (!Number.isFinite(year)) throw new Error(`${code}: no season`);
  return packCup(code, year, data);
}

function packCup(code: WorldCupCode, year: number, data: Pick<CupData, "teams" | "real" | "divisions" | "entrants">): StartCup {
  return {
    code,
    year,
    teams: data.teams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, tla: t.tla, ...(t.crest ? { crest: t.crest } : {}) })),
    divisions: Object.fromEntries(Object.entries(data.divisions).flatMap(([id, league]) => (isDivision(league) ? [[Number(id), league]] : []))),
    real: data.real.map((t): WorldCupTie => {
      const last = t.legs.at(-1);
      return {
        round: t.round,
        homeId: t.homeId,
        awayId: t.awayId,
        legs: t.legs.map((leg) => (leg.result ? [leg.result.home, leg.result.away] : null)),
        ...(last?.penalties ? { penalties: [last.penalties.home, last.penalties.away] } : {}),
      };
    }),
    entrants: data.entrants,
  };
}
