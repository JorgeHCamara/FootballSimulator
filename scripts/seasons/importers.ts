import type { LeagueConfig } from "../../src/config/leagues.ts";
import type { Score } from "../../src/engine/types.ts";
import { dropReplacedPostponements, fetchEspnSeason, type EspnEvent } from "../../src/lib/espn.ts";
import { fetchMatches, type ApiMatch, type ApiMatchStatus } from "../../src/lib/footballData.ts";
import { reviewFootballData } from "../../src/lib/footballDataIdentity.ts";
import { espnFixtureId, resolveClubId } from "../../src/lib/providerIds.ts";
import { isCup, type Competition } from "../../src/lib/seasonFiles.ts";
import { cupLayout, seasonLayout } from "../../src/lib/seasonLayout.ts";

export type Fact = {
  id: number;
  utcDate: string;
  status: "scheduled" | "live" | "finished" | "awarded" | "postponed" | "suspended";
  score?: Score;
  penalties?: Score;
};

export interface Importer {
  name: string;
  supports?(league: Competition): boolean;
  fetch(league: Competition, year: number, report?: (issue: string) => void): Promise<Fact[]>;
}

export function espnFacts(league: Competition, year: number, events: EspnEvent[], report?: (issue: string) => void): Fact[] {
  const { meta, byId } = isCup(league) ? cupLayout(league, year) : seasonLayout(league, year);
  // Explicitly reviewed non-table events such as the MLS All-Star game
  // and Japan's transitional competition. Unknown additions still fail.
  const excluded = new Set("excludedEspnIds" in meta ? meta.excludedEspnIds : []);
  return dropReplacedPostponements(events).filter(event => {
    if (excluded.has(Number(event.id))) return false;
    // A new knockout draw must be reviewed. Continue updating known games
    // while it waits. Missing or changed registered games still fail closed.
    if (report && (isCup(league) || league.continental) && !byId.has(espnFixtureId(event.id))) {
      report("Review new draw event " + event.id);
      return false;
    }
    return true;
  }).map(event => {
    const id = espnFixtureId(event.id);
    const game = byId.get(id);
    const sides = event.competitions[0]?.competitors ?? [];
    const home = sides.find(c => c.homeAway === "home");
    const away = sides.find(c => c.homeAway === "away");
    if (!/^\d+$/.test(event.id) || !game || event.season?.year !== year || !home || !away || sides.length !== 2 ||
      (game.homeId && resolveClubId("espn", home.team.id) !== game.homeId) ||
      (game.awayId && resolveClubId("espn", away.team.id) !== game.awayId))
      throw new Error(league.code + ": review ESPN event " + event.id + " and its participants");
    const type = event.status.type;
    const base = { id, utcDate: event.date };
    // An open slot can supply a round date. It cannot create a real tie or
    // receive a result until the new participants are registered.
    if ((!game.homeId && !/^TBD\b/i.test(home.team.displayName)) ||
        (!game.awayId && !/^TBD\b/i.test(away.team.displayName))) {
      const message = "Review newly named participants for " + id;
      if (!report) throw new Error(message);
      report(message);
      return { ...base, status: "scheduled" };
    }
    if (type.name === "STATUS_POSTPONED") return { ...base, status: "postponed" };
    const stands = !isCup(league) && league.espn?.resultsStand?.includes(event.id);
    if (!stands && (type.name === "STATUS_SUSPENDED" || type.name === "STATUS_ABANDONED")) return { ...base, status: "suspended" };
    if (type.name === "STATUS_CANCELED") throw new Error("Review cancelled event " + id);
    if (stands || (type.completed && type.state === "post")) {
      if (!/^\d+$/.test(home.score ?? "") || !/^\d+$/.test(away.score ?? "")) throw new Error("Missing score " + id);
      const shootout = home.shootoutScore != null || away.shootoutScore != null;
      if (shootout && (!/^\d+$/.test(String(home.shootoutScore)) || !/^\d+$/.test(String(away.shootoutScore))))
        throw new Error("Missing penalties " + id);
      return { ...base, status: "finished", score: { home: Number(home.score), away: Number(away.score) },
        ...(shootout ? { penalties: { home: Number(home.shootoutScore), away: Number(away.shootoutScore) } } : {}) };
    }
    if (!type.completed && type.state === "in") return { ...base, status: "live" };
    if (!type.completed && type.state === "pre") return { ...base, status: "scheduled" };
    throw new Error("Review ESPN status " + type.name + " for " + id);
  });
}

const statusMap: Record<Exclude<ApiMatchStatus, "CANCELLED">, Fact["status"]> = {
  FINISHED: "finished", AWARDED: "awarded", SCHEDULED: "scheduled", TIMED: "scheduled",
  IN_PLAY: "live", PAUSED: "live", SUSPENDED: "suspended", POSTPONED: "postponed",
};

export function footballDataFacts(league: LeagueConfig, year: number, matches: ApiMatch[]): Fact[] {
  const { data, fixtureIds } = reviewFootballData(league, matches);
  if (data.seasonYear !== year) throw new Error("Wrong football-data season");
  const statuses = new Map(matches.filter(m => !m.stage || m.stage === "REGULAR_SEASON")
    .map(m => [fixtureIds.get(m.id), m.status]));
  return data.fixtures.map(({ id, utcDate, result }) => {
    const status = statuses.get(id);
    if (!status || status === "CANCELLED" || !statusMap[status]) throw new Error("Review football-data event " + id);
    return { id, utcDate, status: statusMap[status], ...(result ? { score: result } : {}) };
  });
}

export const espnImporter: Importer = {
  name: "ESPN",
  async fetch(league, year, report) {
    if (!league.espn) throw new Error("No ESPN competition");
    const { slug, seasons } = league.espn;
    return espnFacts(league, year, await fetchEspnSeason(slug, year, seasons, { timeoutMs: 15000 }), report);
  },
};

export function footballDataImporter(apiKey: string): Importer {
  return {
    name: "football-data.org",
    supports: league => !isCup(league) && !league.espnOnly,
    async fetch(league, year) {
      if (isCup(league) || league.espnOnly) throw new Error("Unsupported backup competition");
      const { matches } = await fetchMatches(league.code, apiKey, { signal: AbortSignal.timeout(20000) }, { maxRetries: 0 });
      return footballDataFacts(league, year, matches);
    },
  };
}
