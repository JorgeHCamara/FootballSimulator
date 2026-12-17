import { nationalRegion } from "./tournaments.ts";
import { createRng } from "../../engine/rng.ts";
import { PROFILE, PROFILES } from "./constants.ts";
import { countryLeagues, type CareerData } from "./data.ts";
import { breakthroughForm, clamp, hashSeed, seasonForm } from "./engine.ts";
import type { CareerSetup, SeasonRecord } from "./game.ts";
import { canadianClubs } from "./origins.ts";
import type { PlayerLine } from "./progress.ts";

// Career selection floors reflect competition for places, not FIFA rankings.
export const nations: Readonly<Record<string, { floor: number; primary: string; accent: string }>> = {
  Morocco: { floor: 73, primary: "#af182b", accent: "#008050" },
  Nigeria: { floor: 71, primary: "#008751", accent: "#fff" },
  Ghana: { floor: 69, primary: "#b51b29", accent: "#fcd116" },
  Senegal: { floor: 72, primary: "#00853f", accent: "#fdef42" },
  "New Zealand": { floor: 63, primary: "#161616", accent: "#fff" },
  Brazil: { floor: 77, primary: "#00683e", accent: "#ffdf37" },
  Argentina: { floor: 77, primary: "#196c9e", accent: "#fff" },
  England: { floor: 77, primary: "#a21432", accent: "#fff" },
  France: { floor: 77, primary: "#143d91", accent: "#ef4356" },
  Spain: { floor: 77, primary: "#a21929", accent: "#ffc631" },
  Germany: { floor: 77, primary: "#212121", accent: "#ffce32" },
  Portugal: { floor: 76, primary: "#a91629", accent: "#22b875" },
  Italy: { floor: 76, primary: "#174ca1", accent: "#fff" },
  Netherlands: { floor: 76, primary: "#a13e06", accent: "#ff9336" },
  Belgium: { floor: 75, primary: "#981632", accent: "#ffd348" },
  Uruguay: { floor: 75, primary: "#27668e", accent: "#96e1ff" },
  Colombia: { floor: 74, primary: "#163d91", accent: "#ffdb36" },
  Switzerland: { floor: 73, primary: "#bb1629", accent: "#fff" },
  Denmark: { floor: 73, primary: "#aa1639", accent: "#fff" },
  Japan: { floor: 73, primary: "#173e91", accent: "#fff" },
  Turkey: { floor: 73, primary: "#b41129", accent: "#fff" },
  Austria: { floor: 72, primary: "#a6112d", accent: "#fff" },
  Ecuador: { floor: 72, primary: "#163275", accent: "#ffdb25" },
  Mexico: { floor: 72, primary: "#086146", accent: "#e83b4e" },
  USA: { floor: 72, primary: "#1c3765", accent: "#fa536b" },
  Poland: { floor: 71, primary: "#ac1640", accent: "#fff" },
  Czechia: { floor: 71, primary: "#164078", accent: "#ee4b57" },
  Scotland: { floor: 70, primary: "#0d3772", accent: "#fff" },
  Chile: { floor: 70, primary: "#103d89", accent: "#ef4343" },
  Paraguay: { floor: 70, primary: "#982034", accent: "#a9cfff" },
  Greece: { floor: 70, primary: "#17549d", accent: "#fff" },
  Hungary: { floor: 70, primary: "#9f2039", accent: "#4fbd94" },
  Canada: { floor: 68, primary: "#bd1028", accent: "#fff" },
  Peru: { floor: 68, primary: "#ac1a32", accent: "#fff" },
  "Saudi Arabia": { floor: 66, primary: "#00644c", accent: "#fff" },
  Bolivia: { floor: 65, primary: "#136544", accent: "#ffce32" },
  Luxembourg: { floor: 61, primary: "#962040", accent: "#70d5ff" },
};

/** Tournament stats are already included in each year's international line. */
function internationalRecord(position: CareerSetup["position"], age: number, history: readonly SeasonRecord[], depth: number) {
  let caps = 0, contributions = 0, sheets = 0, tournament = 0;
  for (const year of history) {
    const ago = age - year.age;
    const line = year.international;
    if (ago < 1 || ago > 4 || !line?.apps) continue;
    const weight = (5 - ago) / 4;
    caps += weight * line.apps;
    contributions += weight * (line.goals + line.assists);
    sheets += weight * line.cleanSheets;
    if (year.tournament?.apps) tournament += weight * (year.tournament.won ? 0.06 : 0.025);
  }
  if (!caps) return { experience: 0, trust: 0 };
  const profile = PROFILES[PROFILE[position]];
  const attack = clamp(contributions / (caps * Math.max(0.1, 2 * (profile.goals + profile.assists))), 0, 1);
  const defence = clamp(sheets / (caps * 0.45), 0, 1);
  const output = position === "GK" ? defence : profile.cleanSheets ? 0.75 * defence + 0.25 * attack : attack;
  // Each step down retains 40% of the previous division's reputation bonus.
  // Scale after saturation so even long international careers lose influence.
  const experience = Math.min(1, caps / 15) * 0.4 ** depth;
  const trust = experience * (0.1 + 0.18 * output + Math.min(0.08, tournament));
  return { experience, trust };
}

export function internationalSeason(data: CareerData, setup: CareerSetup, s: SeasonRecord, history: readonly SeasonRecord[] = []): PlayerLine | undefined {
  const nation = nations[setup.country];
  const league = data.league.get(s.league)!;
  const stats = s.leagueStats ?? s;
  if (!nation || s.ovr < nation.floor || stats.apps < 8 || s.minutes < 0.3) return;

  // Use this season's division roster so promotion and relegation change
  // the level of competition. Keep average leagues around 66 neutral.
  // Selectors see the opposition faced this season, independently of how
  // quickly new players can be recruited. Preserve the opening calibration.
  const evolution = data.evolution?.seasons ? data.evolution : undefined;
  const strength = (id: number) => evolution?.clubs[id]?.[0] ?? data.club.get(id)!.q;
  const quality = league.clubs.reduce((sum, id) => sum + strength(id), 0) / league.clubs.length;
  const exposure = Math.min(1, stats.apps / 20, s.minutes / 0.6);
  const gap = quality - clamp(quality, 65.5, 66.5);
  const difficulty = exposure * clamp(gap * 0.02, -0.07, 0.16);

  // Each division below the top flight raises the bar for every nation.
  // Count domestic levels separately from the strength of this season's opponents.
  const depth = league.up ? countryLeagues(data, league.country).findIndex(l => l.code === league.code) : 0;
  const aboveFloor = s.ovr - nation.floor;
  const individual = seasonForm(setup.position, s.minutes, s);
  let form = Math.max(individual, breakthroughForm(setup.position, s));
  let recall = -1;
  let fallback = -1;
  // Compare the recall and debut routes without stacking their bonuses.
  if (aboveFloor > 4 && stats.apps >= 16 && s.minutes >= 0.5) {
    // For regulars, strong individual performances can offset modest
    // positional output, even without a history of international caps.
    if (s.performance !== undefined) form = Math.max(form, 0.7 * form + 0.3 * s.performance);
    const { experience, trust } = internationalRecord(setup.position, s.age, history, depth);
    // Keep negative club form here so past success cannot mask a poor season.
    if (trust > 0) {
      const current = 0.7 * individual + 0.3 * (s.performance ?? individual);
      // Strong opposition reinforces the evidence from recent internationals.
      recall = current + difficulty + trust * (exposure + 1.6 * difficulty);
    }
    const ability = 0.43 * clamp((aboveFloor - 5) / 6, 0, 1);
    const established = 0.55 * clamp((aboveFloor - 4) / 8, 0, 1);
    const credit = ability + experience * (established - ability);
    if (credit > 0) {
      const output = seasonForm(setup.position, s.minutes, { ...s, performance: undefined });
      // Limit the fallback so it cannot turn a routine recall into peak form.
      // Lower divisions require more evidence from current performances.
      fallback = Math.min(0.35, output + credit * 0.8 ** depth);
    }
  }
  // League strength alone cannot rescue zero form. Give it less weight
  // when selection relies on the rating and recent caps fallback.
  const adjusted = form + difficulty * clamp(form / 0.07, 0, 1);
  form = Math.max(adjusted, fallback + difficulty * 0.45, recall);
  // Regional visibility is smaller than the domestic bonus and never stacks with it.
  const home = canadianClubs.has(s.club) ? "Canada" : league.country;
  const region = nationalRegion(home);
  if (aboveFloor >= 4 && region && region === nationalRegion(setup.country)) {
    const domestic = region === "copa" ? 0.13 : 0.08;
    const visibility = home === setup.country ? domestic : domestic * 0.5 * 0.6 ** depth;
    form += visibility * exposure * clamp(Math.max(adjusted, recall) / 0.12, 0, 1);
  }
  form = Math.min(1, form);
  if (form < 0.12 || (nation.floor >= 74 && aboveFloor <= 3 && form < 0.55)) return;
  // A large OVR advantage over the national minimum carries less weight
  // below the top flight. Preserve the base credit for borderline players.
  const advantage = clamp(aboveFloor / 10, 0, 1);
  const rating = advantage - Math.max(0, advantage - 0.5) * (1 - 0.65 ** depth);
  // Phase reputation into the existing club component over three seasons.
  // It can account for at most 2.5% of the score. Resources play no part.
  const level = clamp((strength(s.club) - 60) / 25, 0, 1);
  const reputation = evolution?.clubs[s.club]?.[1];
  const weight = Math.min(3, evolution?.seasons ?? 0) / 12;
  const prestige = reputation === undefined ? level : level + weight * (reputation / 100 - level);
  const score = 0.65 * form + 0.25 * rating + 0.1 * prestige;
  const penalty = depth > 0 ? 0.1 + 0.05 * (depth - 1) : 0;
  const threshold = 0.25 + 0.1 * clamp((nation.floor - 73) / 4, 0, 1) + penalty;
  if (score < threshold) return;

  // A separate stream keeps international fixtures independent of club results.
  const rng = createRng(hashSeed(setup.seed, "international", s.age));
  const profile = PROFILES[PROFILE[setup.position]];
  const apps = 1 + Math.floor(10 * (score - threshold) + rng() * 3);
  const line = { apps, goals: 0, assists: 0, cleanSheets: 0 };
  for (let i = 0; i < apps; i++) {
    if (profile.cleanSheets && rng() < 0.3 + score * 0.12) line.cleanSheets++;
    for (let chance = 0; chance < 2; chance++) {
      const draw = rng() / (0.55 + score * 0.45);
      if (draw < profile.goals) line.goals++;
      else if (draw < profile.goals + profile.assists) line.assists++;
    }
  }
  return line;
}
