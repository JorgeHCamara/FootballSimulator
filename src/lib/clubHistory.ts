import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LeagueConfig } from "../config/leagues.ts";
import { CAREER_TIERS } from "./career/leagueTiers.ts";

const directory = join(process.cwd(), "src", "data");

/** Long-run evidence, joined by club ID across divisions. Top-flight tenure
 * approximates recurring revenue where accounts are unavailable. */
export function clubHistory(leagues: LeagueConfig[]) {
  const tables: Record<string, { table: [number, string, number][]; champion: number }[]> = JSON.parse(readFileSync(join(directory, "history.json"), "utf8")).leagues;
  const honours = JSON.parse(readFileSync(join(directory, "honours/cups-continental.json"), "utf8"));
  const titles = new Map<number, number>();
  const tenure = new Map<number, number>();
  const add = (id: number, points: number) => titles.set(id, (titles.get(id) ?? 0) + points);
  for (const [id, record] of Object.entries(honours.clubs)) {
    for (const [code, competition] of Object.entries(honours.competitions)) {
      const count = (record as Record<string, { titles: number }>)[code]?.titles;
      if (count) add(Number(id), count * ((competition as { group: string }).group === "continental" ? 2 : 0.5));
    }
  }
  for (const league of leagues) {
    const tier = CAREER_TIERS[league.code]!.tier;
    if (leagues.some(l => l.country === league.country && CAREER_TIERS[l.code]!.tier < tier)) continue;
    const seasons = tables[league.code] ?? [];
    const file = join(directory, "history", `${league.slug}.json`);
    if (existsSync(file)) {
      for (const year of JSON.parse(readFileSync(file, "utf8")).seasons) {
        if (year.champion?.footsimuId) add(year.champion.footsimuId, 1);
      }
    } else {
      for (const year of seasons) add(year.champion, 1);
    }
    for (const year of seasons) {
      for (const [id] of year.table) tenure.set(id, (tenure.get(id) ?? 0) + 1 / seasons.length);
    }
  }
  return (id: number) => {
    const prestige = Math.min(1, Math.log1p(titles.get(id) ?? 0) / Math.log(13));
    const resources = tenure.get(id) ?? 0;
    return Math.round(100 * (0.6 * prestige + 0.4 * resources));
  };
}
