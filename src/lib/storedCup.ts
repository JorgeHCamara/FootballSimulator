import { cupForSeason, type CupConfig } from "../config/cups.ts";
import { bracketBase, bracketLines, bracketPairs, type RealCupTie } from "../engine/cup.ts";
import type { CupDraw } from "./cupData.ts";
import { rosterTeams } from "./clubRegistry.ts";
import { cupLayout, singleLegWinner, qualifier, type DrawRegistration } from "./seasonLayout.ts";
import { reviewedFacts, splitDraw } from "./storedSeason.ts";

function validateDraw(cup: CupConfig, year: number, real: RealCupTie[], draw: DrawRegistration[]) {
  const config = cupForSeason(cup, year);
  for (const key of new Set(draw.map(game => game.round))) {
    const index = config.rounds.findIndex(r => r.key === key);
    const round = config.rounds[index]!;
    const previous = config.rounds[index - 1]!;
    const winners = new Map(real.filter(t => t.round === previous.key).map(t =>
      [qualifier(t.legs, previous.legs ?? 1), Date.parse(t.legs.at(-1)!.utcDate)]));
    const base = bracketBase(config);
    const lines = round.bracket ? bracketLines(config, real.filter(t => t.round === config.rounds[base]!.key)
      .sort((a, b) => a.legs[0]!.id - b.legs[0]!.id)) : undefined;
    const used = new Set<number>();
    for (const tie of real.filter(t => t.round === key)) {
      const sides = [tie.homeId, tie.awayId];
      const [first, second] = tie.legs;
      if (!first || first.matchday !== 1 || tie.legs.length !== (round.legs ?? 1) ||
          (second && (second.matchday !== 2 || second.homeId !== first.awayId ||
          Date.parse(second.utcDate) <= Date.parse(first.utcDate))) ||
          sides.some(id => used.has(id) || (winners.get(id) ?? Infinity) >= Date.parse(first.utcDate)) ||
          (lines && !bracketPairs(sides, lines, index - base).pairs.length))
        throw new Error("Unconfirmed or conflicting draw in " + key);
      for (const id of sides) used.add(id);
    }
  }
}

/** Restore the real draw only. The regular cup loader adds the league models,
 * entrants and divisions afterwards, outside the draw's cache entry. */
export function parseStoredCup(cup: CupConfig, year: number, raw: unknown, overrides: unknown): CupDraw {
  const { draw = [], ...facts } = splitDraw(raw);
  const { meta, byId, rounds } = cupLayout(cup, year, draw);
  const { base, patches, gameFor } = reviewedFacts(cup.code, year, facts, overrides, byId, cup.espn.seasons === "split");
  if ([base, patches].some(file => file.groups !== undefined || Object.keys(file.deductions).length))
    throw new Error("Cup draws have no table or points deductions");
  const roster = new Map(rosterTeams(cup.code, year).map(t => [t.id, t]));
  const teams = meta.teamIds.map(id => {
    const team = roster.get(id);
    if (!team) throw new Error("Unregistered cup club " + id);
    return team;
  });
  if (teams.length !== roster.size || new Set(meta.teamIds).size !== roster.size) throw new Error("Invalid cup roster");

  const real: RealCupTie[] = [];
  const open: NonNullable<CupDraw["open"]> = {};
  const venues: Record<number, string> = {};
  const roundDates: CupDraw["roundDates"] = { ...meta.roundDates };
  for (const { round, games } of rounds) {
    const ties = new Map<string, RealCupTie>();
    let first = Infinity;
    // In placeholder rounds the second leg can have a lower provider ID.
    if (draw.some(g => g.round === round.key)) games.sort((a, b) => a.matchday - b.matchday);
    for (const slot of games) {
      const { id, awayId, matchday } = slot;
      let homeId = slot.homeId;
      const source = meta.homeWinnerOf?.[id];
      if (source) {
        const feeder = gameFor(source, true);
        homeId = singleLegWinner(byId.get(source)!, feeder.result, feeder.penalties);
      }
      const { utcDate, result, penalties, venue } = gameFor(id, true);
      first = Math.min(first, Date.parse(utcDate));
      const clubs = [homeId, awayId].filter(side => side !== 0);
      if (clubs.some(side => !roster.has(side))) throw new Error("Unregistered club in cup game " + id);
      if (clubs.length < 2) {
        if (result) throw new Error("Cannot score an unresolved cup game " + id);
        // Only fixed brackets use open games on club pages. Other placeholders
        // supply a round date without turning a simulated draw into a real tie.
        if (round.fixedTies) {
          (open[round.key] ??= []).push({ id, utcDate, clubs });
          if (venue) venues[id] = venue;
        }
        continue;
      }
      if (homeId === awayId || !Number.isSafeInteger(matchday) || matchday < 1) throw new Error("Invalid cup game " + id);
      if (venue && !result) venues[id] = venue;
      const pair = Math.min(homeId, awayId) + "/" + Math.max(homeId, awayId);
      let tie = ties.get(pair);
      if (!tie) {
        tie = { round: round.key, homeId, awayId, legs: [] };
        ties.set(pair, tie);
        real.push(tie);
      }
      if (tie.legs.length >= (round.legs ?? 1)) throw new Error("Unexpected extra leg " + id);
      tie.legs.push({ id, homeId, awayId, matchday, utcDate, result, ...(penalties ? { penalties } : {}) });
    }
    if (Number.isFinite(first)) roundDates[round.key] = new Date(first).toISOString();
  }
  if (draw.length) validateDraw(cup, year, real, draw);
  return { year, teams, real, roundDates,
    ...(Object.keys(venues).length ? { venues } : {}),
    ...(Object.keys(open).length ? { open } : {}) };
}
