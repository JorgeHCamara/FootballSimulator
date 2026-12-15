import { PROFILE, PROFILES, ROTATION, STARTER } from "./constants.ts";
import { continentOf } from "../../config/continents.ts";
import type { CareerData } from "./data.ts";
import { seasonForm } from "./engine.ts";
import type { CareerState, SeasonRecord } from "./game.ts";

/** First year at a new club only. Returning to a familiar country is easier.
 * This shifts the form draw, never the player's rating or promised minutes. */
export function adaptation(data: CareerData, history: SeasonRecord[], club: number, league: string, adaptability: number) {
  const last = history.at(-1);
  if (!last || history.some(s => s.club === club)) return 0;
  const country = data.league.get(league)!.country;
  const from = data.league.get(last.league)?.country;
  const familiar = history.some(s => data.league.get(s.league)?.country === country);
  const distance = last.league === league ? 1 : !from || familiar ? 2 : continentOf(from) === continentOf(country) ? 3 : 4;
  return 0.09 * distance * (20 - adaptability) / 19;
}

export type ManagerMessage = "settling" | "breakthrough" | "training" | "trust" | "struggle" | "veteran";

export function managerMessage(state: CareerState, history: SeasonRecord[], year: SeasonRecord, adjustment: number): ManagerMessage | undefined {
  const previous = history.at(-1);
  if (!previous || previous.manager) return;
  const form = (s: SeasonRecord) => seasonForm(state.setup.position, s.minutes, s);
  const current = form(year);
  const sameClub = previous.club === year.club;
  const recentMessages = history.slice(-5).map(s => s.manager);
  let message: ManagerMessage | undefined;
  if (adjustment >= 0.15 && current < -0.18) message = "settling";
  else if (sameClub && current < -0.3 && form(previous) < -0.2) message = "struggle";
  else if (year.minutes >= STARTER && current > 0.1) {
    if (year.age >= 34) message = "veteran";
    else if (sameClub && previous.minutes < ROTATION) message = "breakthrough";
    else if (sameClub && previous.minutes >= STARTER && form(previous) > 0.1) message = "trust";
    else if (state.traits.professionalism >= 14 && year.ovr > previous.ovr) message = "training";
  }
  return message && !recentMessages.includes(message) ? message : undefined;
}

/** Re-evaluate only after the whole season, including cups and voting. No
 * immediate OVR bonus: the next year's personal trajectory uses this estimate.
 * A medal cannot compensate for a poor season or a handful of appearances. */
export function nextPotential(state: CareerState, year: SeasonRecord, prior: SeasonRecord | undefined, tier: number) {
  const current = state.dynamicPotential;
  const { position } = state.setup;
  const regular = (s: SeasonRecord) => s.minutes >= 0.35 && s.apps >= 12;
  if (!regular(year)) return current;

  const form = seasonForm(position, year.minutes, year);
  const previous = prior && regular(prior) ? seasonForm(position, prior.minutes, prior) : 0;
  if (form < -0.28 && previous < -0.28) return Math.max(50, current - Math.min(1, -form));

  // Dominating a weaker league is less surprising for an established star.
  const ability = Math.max(year.ovr, current);
  const expected = 0.22 + Math.max(0, ability - 78) * 0.015 + tier * 0.06;
  const excess = form - expected;
  if (excess <= 0) return current;
  // Cap recognition at one bonus, even when the same goals win several awards.
  const honoured = year.awards?.length || year.title || year.cups?.some(c => c.apps >= 3 && (c.winner === year.club || c.topScorer));
  const repeat = previous > expected ? 0.35 : 0;
  const evidence = Math.min(2, excess * (2.6 + repeat + (honoured && year.minutes >= 0.6 ? 0.5 : 0)));
  const maturity = year.age - PROFILES[PROFILE[position]].peakShift - (state.traits.timing - 10.5) * 0.3;
  const opportunity = 1 / (1 + Math.max(0, maturity - 23) ** 2 / 30);
  const elite = 1 + Math.max(0, ability - 80) ** 2 / 120;
  const resistance = 1 + Math.max(0, current - state.potential - 2) ** 2 / 60;
  return Math.min(99, current + evidence * opportunity / (elite * resistance));
}
