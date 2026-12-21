import type { LeagueConfig } from "../../src/config/leagues.ts";
import type { Score } from "../../src/engine/types.ts";
import { dropReplacedPostponements, fetchEspnSeason, type EspnEvent, type EspnCompetitor } from "../../src/lib/espn.ts";
import { fetchMatches, type ApiMatch, type ApiMatchStatus } from "../../src/lib/footballData.ts";
import { reviewFootballData } from "../../src/lib/footballDataIdentity.ts";
import { espnFixtureId, resolveClubId } from "../../src/lib/providerIds.ts";
import { isCup, type Competition } from "../../src/lib/seasonFiles.ts";
import { cupLayout, drawRounds, seasonLayout, singleLegWinner, type DrawRegistration } from "../../src/lib/seasonLayout.ts";

export type Fact = {
  id: number;
  utcDate: string;
  status: "scheduled" | "live" | "finished" | "awarded" | "postponed" | "suspended";
  score?: Score;
  penalties?: Score;
};

export type DrawImport = {
  registered: DrawRegistration[];
  candidates: (Omit<DrawRegistration, "matchday"> & { fact: Fact })[];
};

export interface Importer {
  name: string;
  supports?(league: Competition): boolean;
  fetch(league: Competition, year: number, report?: (issue: string) => void, draw?: DrawImport): Promise<Fact[]>;
}

function readFact(league: Competition, event: EspnEvent, home: EspnCompetitor, away: EspnCompetitor, unconfirmed = false): Fact {
  const id = espnFixtureId(event.id);
  const base = { id, utcDate: event.date };
  const type = event.status.type;
  if (type.name === "STATUS_POSTPONED") return { ...base, status: "postponed" };
  const stands = !isCup(league) && league.espn?.resultsStand?.includes(event.id);
  if (!stands && (type.name === "STATUS_SUSPENDED" || type.name === "STATUS_ABANDONED")) return { ...base, status: "suspended" };
  if (type.name === "STATUS_CANCELED") throw new Error("Review cancelled event " + id);
  if (stands || (type.completed && type.state === "post")) {
    if (unconfirmed) throw new Error("Unconfirmed host for " + id);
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
}

export function espnFacts(league: Competition, year: number, events: EspnEvent[], report?: (issue: string) => void, draw?: DrawImport): Fact[] {
  const layout = isCup(league) ? cupLayout(league, year, draw?.registered) : seasonLayout(league, year, draw?.registered);
  const { meta, byId } = layout;
  const stages = drawRounds(league, year);
  // Explicitly reviewed non-table events such as the MLS All-Star game
  // and Japan's transitional competition. Unknown additions still fail.
  const excluded = new Set("excludedEspnIds" in meta ? meta.excludedEspnIds : []);
  const namedHosts: { id: number; host: number; source: number }[] = [];
  const facts = dropReplacedPostponements(events).filter(event => {
    if (excluded.has(Number(event.id))) return false;
    // Separate additions from the required complete set of known fixtures.
    // Unknown stages and clubs are never inferred from dates or names.
    const id = espnFixtureId(event.id);
    const slot = byId.get(id);
    if (draw && report && (!slot || (("rounds" in layout) && (!slot.homeId || !slot.awayId) && !layout.meta.homeWinnerOf?.[id]))) {
      const sides = event.competitions[0]?.competitors ?? [];
      const home = sides.find(c => c.homeAway === "home");
      const away = sides.find(c => c.homeAway === "away");
      const homeId = home && resolveClubId("espn", home.team.id);
      const awayId = away && resolveClubId("espn", away.team.id);
      const slug = event.season?.slug;
      const stage = slug ? stages.find(r => r.espnSlug === slug)
        : "rounds" in layout ? layout.rounds.find(r => slot && r.games.includes(slot))?.round : undefined;
      if (stage && event.season?.year === year && /^\d+$/.test(event.id) &&
          sides.length === 2 && homeId && awayId && home && away &&
          ![home, away].some(c => /^TBD\b/i.test(c.team.displayName))) {
        try {
          draw.candidates.push({ id, round: stage.key, homeId, awayId, fact: readFact(league, event, home, away) });
        } catch (error) {
          report("Review new draw event " + id + ": " + String(error));
        }
      } else if (!slot) report("Review new draw event " + id);
      if (!slot) return false;
    }
    const registered = draw?.registered.find(g => g.id === id);
    if (registered && event.season?.slug && !stages.some(r => r.key === registered.round && r.espnSlug === event.season!.slug))
      throw new Error("Conflicting round for " + id);
    if (report && (isCup(league) || league.continental) && !byId.has(espnFixtureId(event.id))) {
      report("Review new draw event " + event.id);
      return false;
    }
    return true;
  }).map((event): Fact => {
    const id = espnFixtureId(event.id);
    const game = byId.get(id);
    const sides = event.competitions[0]?.competitors ?? [];
    const home = sides.find(c => c.homeAway === "home");
    const away = sides.find(c => c.homeAway === "away");
    if (!/^\d+$/.test(event.id) || !game || event.season?.year !== year || !home || !away || sides.length !== 2 ||
      (game.homeId && resolveClubId("espn", home.team.id) !== game.homeId) ||
      (game.awayId && resolveClubId("espn", away.team.id) !== game.awayId))
      throw new Error(league.code + ": review ESPN event " + event.id + " and its participants");
    const base = { id, utcDate: event.date };
    const source = "homeWinnerOf" in meta && meta.homeWinnerOf?.[id];
    const tbdHome = /^TBD\b/i.test(home.team.displayName);
    if (source && !tbdHome) namedHosts.push({ id, host: resolveClubId("espn", home.team.id) ?? 0, source });
    // An open slot can supply a round date. It cannot create a real tie or
    // receive a result until the new participants are registered.
    if ((!game.homeId && !source && !tbdHome) ||
        (!game.awayId && !/^TBD\b/i.test(away.team.displayName))) {
      const message = "Review newly named participants for " + id;
      if (!report) throw new Error(message);
      if (!draw?.candidates.some(g => g.id === id)) report(message);
      return { ...base, status: "scheduled" };
    }
    return readFact(league, event, home, away, Boolean(source && tbdHome));
  });
  // A feed can list the next draw before the game deciding its host.
  for (const { id, host, source } of namedHosts) {
    const feeder = facts.find(f => f.id === source);
    if (!host || !feeder || singleLegWinner(byId.get(source)!, feeder.score, feeder.penalties) !== host)
      throw new Error("Review cup host for " + id);
  }
  return facts;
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
  async fetch(league, year, report, draw) {
    if (!league.espn) throw new Error("No ESPN competition");
    const { slug, seasons } = league.espn;
    return espnFacts(league, year, await fetchEspnSeason(slug, year, seasons, { timeoutMs: 15000 }), report, draw);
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
