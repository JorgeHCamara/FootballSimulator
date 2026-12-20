// Server and importer only. The schedule owns table matchdays. This index adds
// the reviewed domestic playoffs and stage membership needed to read a season.
import { seasonsOf, type EspnStages, type LeagueConfig } from "../config/leagues.ts";
import { publishedSchedule, seasonKeyFor } from "./fixtureRegistry.ts";
import { domesticLayouts } from "./seasonFiles.ts";

export type Slot = { id: number; homeId: number; awayId: number; matchday: number };

export function seasonLayout(league: LeagueConfig, year: number) {
  const key = league.code + ":" + year;
  const meta = domesticLayouts[key];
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
