import { youthTrust } from "./youth.ts";
import { PROFILE, PROFILES, ROTATION, STARTER } from "./constants.ts";
import { continentOf } from "../../config/continents.ts";
import type { CareerData } from "./data.ts";
import { developmentRate, seasonForm, sustainedOutput } from "./engine.ts";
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

export type ManagerMessage =
  | "settling" | "breakthrough" | "training" | "trust" | "struggle" | "veteran"
  | "prospect" | "debut" | "academy" | "promotion" | "champions" | "loan" | "captain" | "rebound"
  | "finishing" | "creator" | "defence" | "progress" | "rotation" | "bench" | "form";

export function managerMessage(state: CareerState, history: SeasonRecord[], year: SeasonRecord, adjustment: number): ManagerMessage | undefined {
  const previous = history.at(-1);
  if (previous?.manager !== "prospect" && youthTrust(state.setup.position, year) >= 0.65) return "prospect";
  if (!previous) return year.apps ? "debut" : "academy";
  if (previous.manager) return;

  const form = (s: SeasonRecord) => seasonForm(state.setup.position, s.minutes, s);
  const current = form(year);
  const sameClub = previous.club === year.club;
  const regular = year.minutes >= ROTATION;
  const strong = regular && current > 0.1;
  const starter = year.minutes >= STARTER;
  const prior = form(previous);

  // Prefer specific milestones. If a line was used recently, try the next
  // matching observation without drawing randomness from the simulation.
  const candidates: ManagerMessage[] = [];
  if (adjustment >= 0.15 && current < -0.18) candidates.push("settling");
  if (sameClub && current < -0.3 && prior < -0.2) candidates.push("struggle");
  if (strong && starter && sameClub && previous.minutes < ROTATION) candidates.push("breakthrough");
  if (regular && current >= 0 && year.promoted) candidates.push("promotion");
  if (regular && current >= 0 && year.title) candidates.push("champions");
  if (strong) {
    if (year.loan) candidates.push("loan");
    if (year.captain) candidates.push("captain");
    if (sameClub && prior < -0.2) candidates.push("rebound");
    if (year.age >= 34) candidates.push("veteran");
    if (sameClub && previous.minutes >= ROTATION && prior > 0.1) candidates.push("trust");
    if (state.traits.professionalism >= 14 && year.ovr > previous.ovr) candidates.push("training");
    if (year.goals >= 15) candidates.push("finishing");
    if (year.assists >= 8) candidates.push("creator");
    if (year.cleanSheets >= 10) candidates.push("defence");
  }
  if (year.ovr >= previous.ovr + 3 && current >= 0) candidates.push("progress");
  if (regular && !starter && current >= 0) candidates.push("rotation");
  if (!regular && year.minutes < 0.2 && !year.loan) candidates.push("bench");
  if (regular && current < -0.2) candidates.push("form");

  const recent = history.slice(-5).map(s => s.manager);
  return candidates.find(message => !recent.includes(message));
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

  // A full season above the role can disprove the original forecast. Anchor
  // the revision to demonstrated ability, even for a late breakthrough.
  const ability = Math.max(year.ovr, current);
  const proven = sustainedOutput(position, year) >= 0.3;
  const baseline = proven ? ability : current;
  // Dominating a weaker league is less surprising for an established star.
  const expected = 0.22 + Math.max(0, ability - 78) * 0.015 + tier * 0.06;
  const excess = form - expected;
  if (excess <= 0) return baseline;
  // Cap recognition at one bonus, even when the same goals win several awards.
  const honoured = year.awards?.length || year.title || year.cups?.some(c => c.apps >= 3 && (c.winner === year.club || c.topScorer));
  const repeat = previous > expected ? 0.35 : 0;
  const evidence = excess * (2.6 + repeat + (honoured && year.minutes >= 0.6 ? 0.5 : 0));
  const maturity = year.age - PROFILES[PROFILE[position]].peakShift - (state.traits.timing - 10.5) * 0.3;
  const opportunity = developmentRate(year.age) / (1 + Math.max(0, maturity - 23) ** 2 / 30);
  const elite = 1 + Math.max(0, ability - 80) ** 2 / 120;
  return Math.min(99, baseline + evidence * opportunity / elite);
}
