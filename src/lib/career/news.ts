import { catalogue, lastSeason, type ClubEvent } from "../../engine/clubEvents.ts";
import { LAST_AGE } from "./constants.ts";
import type { CareerData } from "./data.ts";
import { divisionOf } from "./divisions.ts";
import { seasons, type CareerState, type SeasonRecord } from "./game.ts";
import type { NewsCountries } from "./newsPreferences.ts";

type Followup = "promoted" | "relegated" | "podium" | "last" | "ongoing";
type Update = { kind: ClubEvent; revival: boolean; year: number; total: number };
type Story = { type: "breakthrough" } | (Update & (
  { type: "start" } | { type: "followup"; reason: Followup }
));
export type CareerStory = { club: number; country: string; mine: boolean } & Story;

function milestone(data: CareerData, state: CareerState, season: SeasonRecord, id: number) {
  const code = season.table.some(r => r[0] === id) ? season.league :
    Object.keys(season.leagues ?? {}).find(k => season.leagues![k]!.table.some(r => r[0] === id));
  if (!code) return;
  const target = divisionOf(data, state, id);
  if (target !== code) return data.league.get(target)!.tier < data.league.get(code)!.tier ? "promoted" : "relegated";
  const table = code === season.league ? season.table : season.leagues![code]!.table;
  if (table.slice(0, 3).some(r => r[0] === id)) return "podium";
}

/** The complete, filtered issue for the latest season. An empty issue skips the popup. */
export function careerNews(data: CareerData, state: CareerState, countries: Readonly<NewsCountries>): CareerStory[] {
  const events = state.evolution?.events;
  const history = seasons(state);
  const season = history.at(-1);
  if (!events || !season) return [];

  const local = data.league.get(season.league)?.country;
  const stories: CareerStory[] = [];
  function location(id: number) {
    const club = data.club.get(id);
    const country = club && data.league.get(club.league)?.country;
    if (country && (countries === "all" || countries.includes(country))) return country;
  }

  const year = history.length + 1;
  if (season.age < LAST_AGE) {
    for (const entry of events.starts) {
      const [club, start, kind, revival] = entry;
      if (start > year || year > lastSeason(entry)) continue;
      const country = location(club);
      if (!country) continue;
      const mine = club === season.club;
      const update = { club, country, mine, kind, revival: !!revival, year: year - start + 1, total: catalogue[kind].overall.length };
      if (start === year) {
        stories.push({ ...update, type: "start" });
      } else {
        const reason = milestone(data, state, season, club) ?? (year === lastSeason(entry) ? "last" : mine ? "ongoing" : undefined);
        if (reason) stories.push({ ...update, type: "followup", reason });
      }
    }
  }
  for (const [club, completed] of events.breakthroughs ?? []) {
    if (completed !== history.length) continue;
    const country = location(club);
    if (country) stories.push({ club, country, mine: club === season.club, type: "breakthrough" });
  }

  const priority = { start: 3, breakthrough: 2, followup: 1 };
  return stories.sort((a, b) => Number(b.mine) - Number(a.mine) ||
    Number(b.country === local) - Number(a.country === local) ||
    priority[b.type] - priority[a.type] || a.club - b.club);
}
