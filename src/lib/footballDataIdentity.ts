import { seasonsOf, type LeagueConfig } from "../config/leagues.ts";
import { applyTeamOverrides } from "../config/teamOverrides.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { clubAliases, rosterTeams } from "./clubRegistry.ts";
import { pairing, publishedSchedule, seasonKeyFor } from "./fixtureRegistry.ts";
import { mapMatches, seasonOf, teamsFromMatches, type ApiMatch } from "./footballData.ts";
import type { LeagueData } from "./leagueData.ts";
import { footballDataFixtureId, resolveClubId } from "./providerIds.ts";

const label = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * Translate one complete regular season atomically. A provider event ID is
 * meaningful only in that provider's namespace. A date is supporting evidence
 * for a club match, never the identity of a game.
 */
export function reviewFootballData(league: LeagueConfig, matches: ApiMatch[]) {
  const { code } = league;
  const season = seasonOf(matches);
  const year = Number(season?.startDate.slice(0, 4));
  const seasonKey = seasonKeyFor(code, year);
  const schedule = publishedSchedule(seasonKey);
  if (!season || !schedule?.teamIds || league.espnOnly || league.firstParty)
    throw new Error(code + ": no reviewed fallback schedule for " + year);

  if (!Number.isSafeInteger(season.id) || !Number.isFinite(Date.parse(season.startDate)))
    throw new Error(seasonKey + ": invalid season");
  const regular = matches.filter(m => !m.stage || m.stage === "REGULAR_SEASON");
  if (matches.some(m => m.season?.id !== season.id || m.season.startDate !== season.startDate))
    throw new Error(seasonKey + ": inconsistent season");
  if (matches.some(m => m.stage && m.stage !== "REGULAR_SEASON" && m.status !== "CANCELLED" &&
      m.homeTeam.id !== null && m.awayTeam.id !== null))
    throw new Error(seasonKey + ": unregistered knockout fixtures");
  if (regular.length !== schedule.byId.size) throw new Error(seasonKey + ": incomplete schedule");

  const roster = rosterTeams(code, year);
  const teams = schedule.teamIds.map(id => {
    const team = roster.find(t => t.id === id);
    if (!team) throw new Error(seasonKey + ": missing club " + id);
    return team;
  });
  const ids = new Map<number, number>();
  const raw = teamsFromMatches(regular);
  const display = applyTeamOverrides(raw, { league: code });
  for (const [i, club] of raw.entries()) {
    const mapped = resolveClubId("footballData", club.id);
    const names = new Set([club.name, club.shortName, display[i]!.name, display[i]!.shortName].map(label).filter(Boolean));
    const candidates = teams.filter(t => mapped !== undefined ? mapped === t.id :
      [t.name, t.shortName, ...clubAliases(t.id)].some(n => names.has(label(n))));
    if (candidates.length !== 1 || !Number.isSafeInteger(club.id) || club.id <= 0)
      throw new Error(seasonKey + ": review football-data club " + club.id);
    ids.set(club.id, candidates[0]!.id);
  }
  if (ids.size !== teams.length || new Set(ids.values()).size !== teams.length)
    throw new Error(seasonKey + ": conflicting roster");

  const day = new Intl.DateTimeFormat("en-CA", { timeZone: leagueTimeZone(code), year: "numeric", month: "2-digit", day: "2-digit" });
  const events = new Map<number, number>();
  const seen = new Set<number>();
  const corroborated = new Map<number, Set<number>>();
  const canonical = regular.map(m => {
    if (m.status === "FINISHED" || m.status === "AWARDED") {
      const { home, away } = m.score.fullTime;
      if (home === null || away === null || !Number.isSafeInteger(home) || !Number.isSafeInteger(away) || home < 0 || away < 0)
        throw new Error(seasonKey + ": invalid result for " + m.id);
    }
    const home = ids.get(m.homeTeam.id!);
    const away = ids.get(m.awayTeam.id!);
    const game = home && away && schedule.byPair.get(pairing(home, away));
    const reviewed = footballDataFixtureId(m.id);
    if (!game || (reviewed !== undefined && reviewed !== game.id) || !Number.isSafeInteger(m.id) || m.id <= 0 || events.has(m.id) || seen.has(game.id) ||
        m.status === "CANCELLED" || !Number.isFinite(Date.parse(m.utcDate)))
      throw new Error(seasonKey + ": review football-data event " + m.id);
    events.set(m.id, game.id);
    seen.add(game.id);
    if (game.date === day.format(new Date(m.utcDate)) || game.matchday === m.matchday) {
      for (const [club, opponent] of [[game.homeId, game.awayId], [game.awayId, game.homeId]] as const) {
        if (!corroborated.has(club)) corroborated.set(club, new Set());
        corroborated.get(club)!.add(opponent);
      }
    }
    return { ...m, id: game.id, matchday: game.matchday,
      homeTeam: { id: game.homeId }, awayTeam: { id: game.awayId } };
  });
  // A unique name alone is insufficient. Verify each team's schedule against
  // a majority of distinct opponents, allowing individual games to move.
  for (const [rawId, id] of ids) {
    if ((corroborated.get(id)?.size ?? 0) < teams.length / 2)
      throw new Error(seasonKey + ": schedule mismatch for football-data club " + rawId);
  }
  const fixtures = mapMatches(canonical).sort((a, b) => Date.parse(a.utcDate) - Date.parse(b.utcDate) || a.id - b.id);
  const data: LeagueData = {
    teams, fixtures, seasonKey, seasonYear: year,
    season: seasonsOf(league) === "split" ? year + "/" + String(year + 1).slice(2) : String(year),
    source: "live", provider: "football-data",
  };
  return { data, clubIds: ids, fixtureIds: events };
}
