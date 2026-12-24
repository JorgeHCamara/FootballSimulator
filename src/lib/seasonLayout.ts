import { PLAYOFF_ID_BASE } from "../engine/playoffs.ts";
import type { Fixture, Score } from "../engine/types.ts";
import { cupForSeason, type CupConfig, type CupRoundKey } from "../config/cups.ts";
// Server and importer only. The schedule owns table matchdays. This index adds
// reviewed playoffs and stage membership needed to read a season.
import { seasonsOf, type EspnStages, type LeagueConfig } from "../config/leagues.ts";
import { publishedSchedule, seasonKeyFor } from "./fixtureRegistry.ts";
import { cupLayouts, leagueLayouts, isCup, type Competition } from "./seasonFiles.ts";

export type Slot = { id: number; homeId: number; awayId: number; matchday: number };

export type DrawRegistration = Slot & { round: CupRoundKey | "knockoutPlayoff" };

export function drawRounds(competition: Competition, year: number) {
  if (isCup(competition)) return cupForSeason(competition, year).rounds;
  if (competition.estadual) {
    const stages = competition.espn!.stages!;
    if (!("table" in stages)) throw new Error("Expected one state championship");
    return competition.playoff!.rounds.map(({ key, legs }, i) => ({
      key: key as DrawRegistration["round"], espnSlug: stages.knockout[i]!, legs,
    }));
  }
  if (!["UCL", "UEL", "UECL"].includes(competition.code)) return [];
  const slugs: Record<string, string> = {
    knockoutPlayoff: "knockout-round-playoffs", roundOf16: "round-of-16",
    quarterFinals: "quarterfinals", semiFinals: "semifinals", final: "final",
  };
  return competition.playoff!.rounds.map(({ key, legs }) => ({
    key: key as DrawRegistration["round"], espnSlug: slugs[key]!, legs,
  }));
}

function validateRegistration(game: DrawRegistration, teams: readonly number[], legs: number) {
  const { id, homeId, awayId, matchday } = game;
  if (Object.keys(game).some(key => !["round", "id", "homeId", "awayId", "matchday"].includes(key)) ||
      ![id, homeId, awayId, matchday].every(n => Number.isSafeInteger(n) && n > 0) ||
      id >= PLAYOFF_ID_BASE || matchday > legs || homeId === awayId ||
      !teams.includes(homeId) || !teams.includes(awayId))
    throw new Error("Invalid draw registration " + id);
}

export function seasonLayout(league: LeagueConfig, year: number, draw: DrawRegistration[] = []) {
  const key = league.code + ":" + year;
  const meta = leagueLayouts[key];
  if (!meta) throw new Error("Unregistered season " + key);
  const base = seasonKeyFor(league.code, year, league.espnOnly);
  const label = seasonsOf(league) === "split" ? year + "/" + String(year + 1).slice(2) : String(year);
  const stages = league.espn?.stages;
  const sets: readonly (EspnStages | undefined)[] = !stages || "table" in stages ? [stages] : stages;
  const byId = new Map<number, Slot>();
  const tables = sets.map(stage => {
    const seasonKey = sets.length > 1 ? base + ":" + stage!.table : base;
    const schedule = publishedSchedule(seasonKey);
    if (!schedule) throw new Error("Unregistered table " + seasonKey);
    const games = [...schedule.byId.values()];
    const playoffs = (meta.playoffs?.[seasonKey] ?? []).map(row => ({
      id: row[0]!, homeId: row[1]!, awayId: row[2]!, matchday: row[3]!,
    }));
    for (const slot of [...games, ...playoffs]) {
      if (byId.has(slot.id)) throw new Error(key + ": duplicate game " + slot.id);
      byId.set(slot.id, slot);
    }
    const season = stage?.name ? stage.name + " " + (stage.yearOffset === undefined ? label : year + stage.yearOffset) : label;
    return { seasonKey, season, stage, games, playoffs, teamIds: schedule.teamIds };
  });
  if (draw.length) {
    const rounds = drawRounds(league, year);
    const table = tables[0]!;
    const teams = table.games.flatMap(g => [g.homeId, g.awayId]);
    for (const game of draw) {
      const index = rounds.findIndex(r => r.key === game.round);
      if (byId.has(game.id) || index < 0) throw new Error("Invalid playoff game " + game.id);
      validateRegistration(game, teams, rounds[index]!.legs ?? 1);
      // The engine numbers playoff matchdays across the whole knockout phase.
      const matchday = rounds.slice(0, index).reduce((n, r) => n + (r.legs ?? 1), game.matchday);
      const slot = { id: game.id, homeId: game.homeId, awayId: game.awayId, matchday };
      table.playoffs.push(slot);
      byId.set(game.id, slot);
    }
  }
  // Config orders tournaments latest first. All tables in these reviewed
  // seasons are published, including Liga MX's next calendar year.
  return { meta, tables, byId };
}

// Each row freezes a game's two sides and leg matchday. Zero means a side
// awaiting the draw, never a team ID or a participant in a simulated tie.
export function cupLayout(cup: CupConfig, year: number, draw: DrawRegistration[] = []) {
  const meta = cupLayouts[cup.code + ":" + year];
  if (!meta) throw new Error("Unregistered cup " + cup.code);
  const byId = new Map<number, Slot>();
  const rounds = cupForSeason(cup, year).rounds.map(round => {
    const games = (meta.rounds[round.key] ?? []).map(row => {
      const [id, homeId, awayId, matchday] = row as [number, number, number, number];
      if (byId.has(id) || !Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid cup game " + id);
      const slot = { id, homeId, awayId, matchday };
      byId.set(id, slot);
      return slot;
    });
    if (games.length > round.ties * (round.legs ?? 1)) throw new Error("Too many games in " + round.key);
    return { round, games };
  });
  for (const [id, source] of Object.entries(meta.homeWinnerOf ?? {})) {
    const index = rounds.findIndex(r => r.games.some(g => g.id === Number(id)));
    const previous = rounds[index - 1];
    const feeder = previous?.games.find(g => g.id === source);
    if (!feeder?.homeId || !feeder.awayId || (previous?.round.legs ?? 1) !== 1 || byId.get(Number(id))?.homeId !== 0)
      throw new Error("Invalid cup winner link for " + id);
  }
  // A publication may append games or fill previously open slots. It cannot
  // rewrite reviewed sides, attach new entrants or change the format.
  if (!Array.isArray(draw)) throw new Error("Invalid cup registrations");
  for (const game of draw) {
    const { round, id, homeId, awayId, matchday } = game;
    const target = rounds.find(r => r.round.key === round);
    const slot = byId.get(id);
    if (!target || target === rounds[0] || target.round.entrantsFrom || target.round.fixedTies)
      throw new Error("Invalid cup registration " + id);
    validateRegistration(game, meta.teamIds, target.round.legs ?? 1);
    if (slot) {
      if (!target.games.includes(slot) || meta.homeWinnerOf?.[id] || (slot.homeId && slot.awayId) ||
          (slot.homeId && slot.homeId !== homeId) || (slot.awayId && slot.awayId !== awayId) ||
          (slot.matchday && slot.matchday !== matchday))
        throw new Error("Conflicting cup registration " + id);
      Object.assign(slot, { homeId, awayId, matchday });
    } else {
      if (target.games.length >= target.round.ties * (target.round.legs ?? 1))
        throw new Error("Too many games in " + round);
      target.games.push(game);
      byId.set(id, game);
    }
  }
  return { meta, byId, rounds };
}

/** Zero keeps the slot open until a result (and any required shootout) is final. */
export function singleLegWinner(game: Slot, score?: Score | null, penalties?: Score) {
  const decider = score && score.home === score.away ? penalties : score;
  if (!decider || decider.home === decider.away) return 0;
  return decider.home > decider.away ? game.homeId : game.awayId;
}

// Only confirmed winners can enter a newly published tie. Use the final
// leg's orientation for both the aggregate and any decisive shootout.
export function qualifier(legs: Fixture[], count: number) {
  const last = legs.at(-1)!;
  if (legs.length !== count || legs.some(g => !g.result)) return 0;
  const total = { home: 0, away: 0 };
  for (const leg of legs) {
    const same = leg.homeId === last.homeId;
    total.home += same ? leg.result!.home : leg.result!.away;
    total.away += same ? leg.result!.away : leg.result!.home;
  }
  return singleLegWinner(last, total, last.penalties);
}
