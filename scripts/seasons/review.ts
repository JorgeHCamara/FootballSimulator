// Offline review of candidate seasons and historical backtests only.
// Importers cannot publish new identities or schedules without review.
import { gamesPerTeam, isStage, type EspnStages, type LeagueConfig } from "../../src/config/leagues.ts";
import { cupForSeason, type CupConfig, type CupRoundKey } from "../../src/config/cups.ts";
import { applyTeamOverrides } from "../../src/config/teamOverrides.ts";
import type { Fixture } from "../../src/engine/types.ts";
import type { RealCupTie } from "../../src/engine/cup.ts";
import { registeredTeams } from "../../src/lib/clubRegistry.ts";
import { currentSeasonYear, earlyRollover, seasonOver, inferGroups, standingResults, withRetry, type LeagueData, type Tournament } from "../../src/lib/leagueData.ts";
import { currentSeasonYear as cupYear, groupLegs, eventRound, calendarSlug, type CupDraw } from "../../src/lib/cupData.ts";
import { espnClubId } from "../../src/lib/providerIds.ts";
import { restoreMatchdays, seasonKeyFor } from "../../src/lib/fixtureRegistry.ts";
import { unscheduledGames } from "../../src/lib/unscheduled.ts";
import { espnFixtures, espnOpenGames, espnTeams, espnVenues, espnSplitSeason, fetchEspnYear, fetchEspnDeductions, fetchEspnGroups, fetchEspnSeason, type EspnOpenGame, type EspnEvent, type EspnInit } from "../../src/lib/espn.ts";

export async function reviewLeagueSeason(league: LeagueConfig, years?: readonly number[]): Promise<LeagueData> {
  const feed = league.espn;
  if (!feed) throw new Error(`${league.code} has no ESPN feed`);
  const { slug, seasons, weeklyRounds } = feed;
  const init: EspnInit = { cache: "no-store" };
  const perTeam = gamesPerTeam(league);
  const current = currentSeasonYear(league);
  for (const year of years ?? [current, current - 1]) {
    let all = standingResults(await fetchEspnSeason(slug, year, seasons, init), feed.resultsStand);
    // Optional groups (a split later in the season): one table until they exist.
    const groups = league.groups
      ? await withRetry(() => loadEspnGroups(league, year, init)).catch((error) => {
          if (league.groupsOptional) return undefined;
          throw error;
        })
      : undefined;
    // The tournament to show: the first listed (latest) with at least half its
    // table published; a single tournament is always used.
    const stageSets = feed.stages === undefined ? [] : "table" in feed.stages ? [feed.stages] : [...feed.stages];
    const tableGames = (set: EspnStages) => all.filter((e) => isStage(e.season?.slug, set.table)).length;
    const stages = stageSets.find((set) => stageSets.length === 1 || tableGames(set) >= (league.teams * perTeam) / 4) ?? stageSets.at(-1);
    if (groups) {
      // Only games between member clubs: drops exhibitions such as the MLS All-Star game.
      // With stages, only the tables': knockout games can bring in clubs from
      // another competition (Sudamericana: the Libertadores third-placed clubs).
      const members = new Set(groups.flatMap((g) => g.teamIds));
      const isMember = (id: string | undefined) => id !== undefined && members.has(espnClubId(id));
      const isTable = (slug: string | undefined) => stageSets.length === 0 || stageSets.some((set) => isStage(slug, set.table));
      all = all.filter((e) => !isTable(e.season?.slug) || (e.competitions[0]?.competitors ?? []).every((c) => isMember(c.team.id)));
    }
    const yearLabel = seasons === "split" ? `${year}/${String(year + 1).slice(2)}` : String(year);
    const baseKey = seasonKeyFor(league.code, year, league.espnOnly);
    const seasonKey = baseKey + (stageSets.length > 1 && stages ? ":" + stages.table : "");
    // Games after a club's full league schedule are post-season (play-offs);
    // they feed the play-off bracket, or are left out when the site has none.
    const split = (set: EspnStages | undefined) =>
      set
        ? {
            league: all.filter((e) => isStage(e.season?.slug, set.table)),
            postseason: all.filter((e) => set.knockout.includes(e.season?.slug ?? "")),
          }
        : espnSplitSeason(all, perTeam);
    // Cancelled play-off games (e.g. a series' unneeded game 3) are left out.
    const realPostseason = (events: EspnEvent[]) => espnFixtures(events.filter((e) => e.status.type.name !== "STATUS_CANCELED"));
    const { league: events, postseason } = split(stages);
    const fixtures = restoreMatchdays(seasonKey, espnFixtures(events, weeklyRounds ? { weekly: true } : { roundCount: perTeam }));
    // Skip a year until at least half of its games are published, unless it's a calendar year's new season of one
    // double round robin (the Brasileirão) with its first round out and the last season over (issue #177): then it's
    // shown from its first round, the games it still owes standing in for the unpublished ones (src/lib/unscheduled.ts).
    let unscheduled: Fixture[] = [];
    if (fixtures.length < (league.teams * perTeam) / 4) {
      if (years || !earlyRollover(league, year, current, fixtures)) continue;
      // The last season still on (or its play-off): that's the season to show (and the next year tried anyway).
      const previous = await reviewLeagueSeason(league, [year - 1]).catch(() => undefined);
      if (previous && !seasonOver(league, previous)) return previous;
      unscheduled = unscheduledGames(fixtures, perTeam);
      if (!unscheduled.length) continue;
    }
    // A season of several tournaments: each one with games, with its own predictions.
    const tournaments: Tournament[] = [];
    const tournamentEvents: EspnEvent[] = [];
    if (stageSets.length > 1) {
      for (const set of stageSets) {
        const parts = split(set);
        if (parts.league.length === 0) continue;
        tournamentEvents.push(...parts.league, ...parts.postseason);
        const own = restoreMatchdays(baseKey + ":" + set.table, espnFixtures(parts.league, { roundCount: set.gamesPerTeam ?? perTeam }));
        const playoff = set.playoff === null ? undefined : (set.playoff ?? league.playoff);
        tournaments.push({
          id: set.table,
          name: set.name ?? set.table,
          season: set.name ? `${set.name} ${set.yearOffset !== undefined ? year + set.yearOffset : yearLabel}` : yearLabel,
          fixtures: set === stages && !set.gamesPerTeam ? fixtures : own,
          ...(playoff && parts.postseason.length ? { postseason: realPostseason(parts.postseason) } : {}),
          seasonKey: `${baseKey}:${set.table}`,
          ...(set.groups ? { groups: inferGroups(own, set.groups.map((g) => g.id)) } : {}),
        });
      }
    }
    // Deductions in ESPN's current standings: the current tournament's table.
    const deductions = feed.deductions
      ? await fetchEspnDeductions(slug, year, init).catch((error) => {
          console.warn(`${league.code}: no ESPN standings for deductions:`, error);
          return {};
        })
      : {};
    const splitStage = league.split?.espnStage;
    const firstPhaseIds = splitStage ? events.filter((e) => e.season?.slug === splitStage).map((e) => Number(e.id)) : [];
    return {
      // Knockout games can bring in clubs from outside the table (see above), which need names too.
      teams: registeredTeams(league.code,
        applyTeamOverrides(espnTeams(stages ? [...events, ...postseason, ...tournamentEvents] : events), { league: league.code }),
      ),
      fixtures,
      season: stages?.name ? `${stages.name} ${stages.yearOffset !== undefined ? year + stages.yearOffset : yearLabel}` : yearLabel,
      // Each tournament of a season (Apertura, Clausura) keeps its own predictions.
      seasonKey,
      seasonYear: year,
      source: "live",
      provider: "espn",
      venues: espnVenues([...events, ...tournamentEvents]),
      ...(league.playoff && postseason.length ? { postseason: realPostseason(postseason) } : {}),
      ...(unscheduled.length ? { unscheduled } : {}),
      ...(groups ? { groups } : {}),
      ...(tournaments.length > 1 ? { tournaments } : {}),
      ...(Object.keys(deductions).length ? { deductions } : {}),
      // Only when the split's games are out too (else every game is the first phase's anyway).
      ...(firstPhaseIds.length && firstPhaseIds.length < fixtures.length ? { firstPhaseIds } : {}),
    };
  }
  throw new Error(`No ${league.code} fixtures on ESPN for ${(years ?? [current, current - 1]).join(" or ")}`);
}

/** The league's groups (conferences) with their clubs, matched to the config by ESPN's group names. */
async function loadEspnGroups(league: LeagueConfig, year: number, init: EspnInit) {
  const espnGroups = await fetchEspnGroups(league.espn!.slug, year, init);
  return league.groups!.map((group) => {
    const found = espnGroups.find((g) => g.name.includes(group.espnName));
    if (!found || found.teamIds.length === 0) throw new Error(`${league.code}: no "${group.espnName}" group in ESPN standings for ${year}`);
    return { id: group.id, teamIds: found.teamIds };
  });
}

/** A cup's draw read from ESPN (the current season, else the last): exported for its tests. */
export async function loadEspnCupDraw(cup: CupConfig, init: EspnInit = { cache: "no-store" }): Promise<CupDraw> {
  const current = cupYear(cup);
  for (const year of [current, current - 1]) {
    const years = cup.espn.seasons === "split" ? [year, year + 1] : [year];
    const boards = await Promise.all(years.map((y) => fetchEspnYear(cup.espn.slug, y, init)));
    const events = new Map<string, EspnEvent>();
    for (const e of boards.flatMap((b) => b.events ?? [])) if (e.season?.year === year) events.set(e.id, e);
    const all = [...events.values()];
    // The season's own board carries the round calendar.
    const calendar = boards.find((b) => b.leagues?.[0]?.season?.year === year)?.leagues?.[0]?.calendar?.[0]?.entries ?? [];
    // That season's own rounds (CupConfig.formats: the Copa do Brasil's change with its number of clubs).
    const { rounds } = cupForSeason(cup, year);
    const byRound = rounds.map((round) => all.filter((e) => eventRound(e, rounds, calendar)?.key === round.key));
    // A new season counts once a round is (at least half) drawn: the first,
    // or a later one when a season skips its opening round (the EFL Cup's
    // preliminary round is only held when the numbers need it).
    if (!rounds.some((round, r) => byRound[r]!.length >= round.ties / 2)) continue;

    const real: RealCupTie[] = rounds.flatMap((round, r) =>
      groupLegs(espnFixtures(byRound[r]!)).map((legs) => ({ round: round.key, homeId: legs[0]!.homeId, awayId: legs[0]!.awayId, legs })),
    );
    const roundDates: Partial<Record<CupRoundKey, string>> = {};
    rounds.forEach((round, r) => {
      // Scheduled games (even with clubs still "TBD") carry the real kick-off;
      // otherwise near the end of the round's calendar window (a window opens
      // as soon as the previous round ends, so its start is too early).
      const kickoffs = byRound[r]!.map((e) => e.date).filter((d) => !Number.isNaN(Date.parse(d))).sort();
      if (kickoffs[0]) {
        roundDates[round.key] = new Date(kickoffs[0]).toISOString();
        return;
      }
      const entry = calendar.find((c) => calendarSlug(c.label) === round.espnSlug);
      if (entry) {
        const start = Date.parse(entry.startDate);
        const end = Date.parse(entry.endDate);
        const date = new Date(Number.isNaN(end) ? start + 5 * 86_400_000 : Math.max(start, end - 2 * 86_400_000));
        date.setUTCHours(19, 0, 0, 0); // an evening kick-off, not the window's boundary time
        roundDates[round.key] = date.toISOString();
      }
    });
    // Fixed ties: a club already named for a game whose opponent is still "TBD" is in the cup too.
    const knownSides = rounds.some((round) => round.fixedTies);
    // Grounds of the games still to play only: a played game's isn't shown anywhere.
    const venues = espnVenues(all.filter((e) => real.some((t) => t.legs.some((f) => f.id === Number(e.id) && !f.result))));
    const open: Partial<Record<CupRoundKey, EspnOpenGame[]>> = {};
    rounds.forEach((round, r) => {
      const games = round.fixedTies ? espnOpenGames(byRound[r]!) : [];
      if (!games.length) return;
      open[round.key] = games;
      Object.assign(venues, espnVenues(byRound[r]!.filter((e) => games.some((g) => g.id === Number(e.id)))));
    });
    return {
      year,
      real,
      roundDates,
      teams: registeredTeams(cup.code, applyTeamOverrides(espnTeams(all, { knownSides }))),
      ...(Object.keys(venues).length ? { venues } : {}),
      ...(Object.keys(open).length ? { open } : {}),
    };
  }
  throw new Error(`No ${cup.code} first round on ESPN for ${current} or ${current - 1}`);
}
