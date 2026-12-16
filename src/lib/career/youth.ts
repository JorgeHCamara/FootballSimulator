import { sampleNormal, samplePoisson } from "../../engine/match.ts";
import { createRng } from "../../engine/rng.ts";
import { PROFILE, PROFILES, ROTATION, STARTER, type Position } from "./constants.ts";
import { clamp, hashSeed, seasonForm, type PlayerTraits } from "./engine.ts";
import type { CareerSetup, SeasonRecord } from "./game.ts";
import type { PlayerLine } from "./progress.ts";

export type YouthSeason = PlayerLine & { age: number };

/** Independent of the senior calendar, club draw and development curve. */
export function youthCareer(setup: CareerSetup, traits: PlayerTraits, potential: number) {
  const rng = createRng(hashSeed(setup.seed, "youth"));
  const profile = PROFILES[PROFILE[setup.position]];
  const ability = (potential - 74) / 20 + (traits.professionalism - traits.timing) / 20 + 0.7 * sampleNormal(rng);
  let score = 0;
  const youth = [13, 14, 15].map((age, index) => {
    const form = ability + sampleNormal(rng) * (1 - traits.consistency / 40);
    const apps = Math.round(clamp(19 + index * 3 + 2 * form + sampleNormal(rng) * 2, 10, 24 + index * 3));
    const chances = apps * 1.8;
    const level = clamp(1 + 0.36 * form, 0.12, 2.4);
    const goals = samplePoisson(chances * profile.goals * level, rng);
    const assists = samplePoisson(chances * profile.assists * level, rng);
    let cleanSheets = 0;
    if (profile.cleanSheets) {
      for (let i = 0; i < apps; i++) if (rng() < 0.32 * level) cleanSheets++;
    }
    // Judge production against the position. Recent performances carry more weight.
    const expected = chances * (profile.goals + profile.assists);
    const attack = (goals + assists - expected) / Math.max(3, expected);
    const defence = (cleanSheets - 0.32 * apps) / (0.32 * apps);
    const output = profile.cleanSheets ? defence : attack;
    score += (index + 1) / 6 * (0.65 * form + 0.9 * output);
    return { age, apps, goals, assists, cleanSheets };
  });
  // Bring typical graduates into the low 60s. Keep the original curve
  // for standout performances so the odds of 65–68 stay the same.
  const graduate = 61.5 + (score > 0 ? 2.4 : 3.5) * score;
  const initialOvr = clamp(Math.round(Math.max(graduate, 60.1 + 3.55 * score)), 55, 68);
  return { youth, initialOvr };
}

/** A few good cameos earn opportunities at this club, not a starting place.
 * Evaluate contribution against time on the pitch, with a minimum sample. */
export function youthTrust(position: Position, year: SeasonRecord) {
  const stats = year.leagueStats ?? year;
  if (year.age >= 20 || year.loan || year.minutes >= ROTATION || Math.min(stats.apps, year.apps) < 5 || year.minutes < 0.04) return 0;
  const form = seasonForm(position, year.minutes, year) / year.minutes;
  // A manager can also see a good performance without a goal or assist.
  const impression = Math.max(form, (year.performance ?? 0) * 0.6 + Math.min(0, form));
  return clamp(1.8 * impression, 0, 1) * Math.min(1, stats.apps / 6);
}

/** A manager can introduce a young player gradually, even in a deep squad.
 * The draw is stable between the offer and the season. Trust stays at home. */
export function youthMinutes(setup: CareerSetup, age: number, ovr: number, club: number, q: number, last?: SeasonRecord) {
  // A productive rotation player keeps the role when graduating from the
  // youth loan window. The regular squad and division limits still apply.
  if (age <= 21 && last?.club === club && !last.loan && last.minutes >= ROTATION && last.minutes < STARTER &&
      seasonForm(setup.position, last.minutes, last) >= 0.1) return last.minutes;
  if (age >= 21) return 0;
  const rng = createRng(hashSeed(setup.seed, "opportunity", age, club));
  const readiness = clamp((ovr - 58) / 10, 0, 1) ** 2;
  const competition = clamp((90 - q) / 7, 0.35, 1.25);
  const chance = readiness * (0.04 + rng() * 0.04) * competition;
  const introduction = 0.015 + chance * (1 + 0.5 * (age - 16));
  const trust = last?.club === club ? youthTrust(setup.position, last) : 0;
  const earned = last && trust ? last.minutes * 0.8 + trust * 0.22 * competition : 0;
  return Math.max(introduction, earned);
}

/** Separate brief substitute outings from full matches. Keep goals, assists,
 * match impact and development tied to actual playing time. */
export function youthAppearances(setup: CareerSetup, age: number, minutes: number, games: number) {
  const apps = Math.round(games * minutes);
  if (age >= 23 || setup.position === "GK" || minutes >= STARTER) return apps;
  const rng = createRng(hashSeed(setup.seed, "substitutions", age));
  // Split a portion of the allotted minutes into 15–35 minute appearances.
  // As the player establishes himself more of that time comes from starts.
  const share = Math.min(1, (23 - age) / 3) * (1 - minutes / STARTER) ** 2;
  let remaining = Math.max(0, minutes - 0.015) * share * games * 90;
  let appearances = Math.round(games * minutes - remaining / 90);
  while (remaining >= 15 && appearances < games) {
    remaining -= 15 + Math.floor(rng() * 21);
    appearances++;
  }
  return Math.max(apps, appearances);
}
