import type { Score } from "../engine/types.ts";
import { cupForSeason, type CupConfig } from "../config/cups.ts";
// Server and importer only. The schedule owns table matchdays. This index adds
// reviewed playoffs and stage membership needed to read a season.
import { seasonsOf, type EspnStages, type LeagueConfig } from "../config/leagues.ts";
import { publishedSchedule, seasonKeyFor } from "./fixtureRegistry.ts";
import { cupLayouts, leagueLayouts } from "./seasonFiles.ts";

export type Slot = { id: number; homeId: number; awayId: number; matchday: number };

export function seasonLayout(league: LeagueConfig, year: number) {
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
  // Config orders tournaments latest first. All tables in these reviewed
  // seasons are published, including Liga MX's next calendar year.
  return { meta, tables, byId };
}

// Each row freezes a game's two sides and leg matchday. Zero means a side
// awaiting the draw, never a team ID or a participant in a simulated tie.
export function cupLayout(cup: CupConfig, year: number) {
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
  return { meta, byId, rounds };
}

/** Zero keeps the slot open until a result (and any required shootout) is final. */
export function singleLegWinner(game: Slot, score?: Score | null, penalties?: Score) {
  const decider = score && score.home === score.away ? penalties : score;
  if (!decider || decider.home === decider.away) return 0;
  return decider.home > decider.away ? game.homeId : game.awayId;
}
