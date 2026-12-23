import type { LeagueConfig } from "../config/leagues.ts";
import { computeStandings } from "../engine/standings.ts";
import type { Fixture } from "../engine/types.ts";
import type { LeagueData } from "./leagueData.ts";
import { drawRounds, qualifier, type DrawRegistration } from "./seasonLayout.ts";

// Validate real knockout fixtures against the finished league phase, never a
// simulated table. Each pair of adjacent positions shares a UEFA draw path.
export function validateUefaDraw(league: LeagueConfig, data: LeagueData, draw: DrawRegistration[]) {
  if (data.fixtures.some(g => !g.result)) throw new Error("Unfinished UEFA league phase");
  const table = computeStandings(data.teams, data.fixtures, Object.fromEntries(data.fixtures.map(g => [g.id, g.result!])),
    { tiebreakers: league.tiebreakers, deductions: data.deductions });
  const ranks = new Map(table.map(row => [row.teamId, row.position]));
  const fixtures = new Map(data.postseason!.map(g => [g.id, g]));
  const end = Math.max(...data.fixtures.map(g => Date.parse(g.utcDate)));
  let qualified = new Map(table.slice(8, 24).map(row => [row.teamId, end]));
  // Winners carry the path of the higher seed, including after an upset.
  const path = new Map<number, number>();
  for (const round of drawRounds(league, data.seasonYear!)) {
    if (round.key === "roundOf16") {
      for (const row of table.slice(0, 8)) qualified.set(row.teamId, end);
    }
    const pairs = new Map<string, Fixture[]>();
    for (const game of draw.filter(g => g.round === round.key)) {
      const key = [game.homeId, game.awayId].sort((a, b) => a - b).join("/");
      const legs = pairs.get(key) ?? [];
      legs.push(fixtures.get(game.id)!);
      pairs.set(key, legs);
    }
    const next = new Map<number, number>();
    for (const legs of pairs.values()) {
      legs.sort((a, b) => a.matchday - b.matchday);
      const [first, second] = legs;
      if (!first || legs.length !== round.legs || (second && (first.homeId !== second.awayId ||
          second.matchday !== first.matchday + 1 || Date.parse(first.utcDate) >= Date.parse(second.utcDate))))
        throw new Error("Incomplete UEFA tie");
      const [a, b] = ranks.get(first.homeId)! < ranks.get(first.awayId)!
        ? [first.homeId, first.awayId] : [first.awayId, first.homeId];
      for (const id of [a, b]) {
        if ((qualified.get(id) ?? Infinity) >= Date.parse(first.utcDate)) throw new Error("Unconfirmed UEFA qualifier " + id);
        qualified.delete(id);
      }
      const seed = Math.floor((ranks.get(a)! - 1) / 2);
      const opponent = Math.floor((ranks.get(b)! - 1) / 2);
      if ((round.key === "knockoutPlayoff" && seed + opponent !== 15) ||
          (round.key === "roundOf16" && (seed > 3 || path.get(b) !== 7 - seed)) ||
          (round.key === "quarterFinals" && path.get(a)! + path.get(b)! !== 3) ||
          (round.key === "semiFinals" && path.get(a) === path.get(b)))
        throw new Error("Invalid UEFA draw path");
      const winner = qualifier(legs, round.legs);
      if (winner) {
        next.set(winner, Date.parse(legs.at(-1)!.utcDate));
        path.set(winner, round.key === "quarterFinals" ? Math.min(path.get(a)!, path.get(b)!) : seed);
      }
    }
    qualified = next;
  }
}
