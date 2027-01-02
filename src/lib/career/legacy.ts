import { CLEAN_SHEET_RATE, PROFILE, PROFILES, ROTATION, STARTER } from "./constants.ts";
import type { CareerData } from "./data.ts";
import { clamp, outputAboveRole, seasonForm } from "./engine.ts";
import { seasons, type CareerState, type SeasonRecord } from "./game.ts";
import { clubLegacy } from "./supporters.ts";
import { nationalStrength } from "./tournaments.ts";

/** Maximum points. The retirement screen shows the same integer contributions we add. */
export const legacyWeights = {
  performance: 25, ability: 15, club: 15, international: 15,
  awards: 10, expectations: 10, loyalty: 5, longevity: 5,
} as const;

export const legacyTiers = [
  [98, "greatest"], [93, "legend"], [85, "worldClass"], [75, "exceptional"],
  [65, "distinguished"], [50, "successful"], [35, "professional"], [20, "modest"], [0, "unfulfilled"],
] as const;
export const legacyTier = (score: number) => legacyTiers.find(([min]) => score >= min)![1];

const unit = (x: number) => clamp(x, 0, 1);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
// Missing seasons count as zero. One great season can't earn the full career score.
const best = (values: number[], count: number) => sum([...values].sort((a, b) => b - a).slice(0, count)) / count;
const cupValue: Record<string, number> = {
  "Champions League": 3, Libertadores: 3, "Europa League": 1.8, Sudamericana: 1.8, "Conference League": 1.4,
};

function internationalRun(s: SeasonRecord, state: CareerState) {
  const cup = s.tournament;
  if (!cup?.apps || !cup.games.length) return 0;
  const round = cup.games.at(-1)!.round;
  const progress = cup.won ? 1 : round === 2 ? 0.55 : round === 4 ? 0.32 : round === 8 ? 0.14 : 0;
  const share = cup.apps / cup.games.length;
  const form = unit(0.65 + outputAboveRole(state.setup.position, cup));
  const world = cup.cup === "world";
  const strength = nationalStrength(state.setup.country, state.setup.seed, cup.year) ?? 90;
  const upset = world ? unit((90 - strength) / 16) : 0;
  // International lines already include tournament appearances. Credit the run
  // separately for finishing deep, without adding those caps or goals again.
  return (world ? 5.5 : 2.5) * progress * (1 + upset) * share * (0.65 + 0.35 * form);
}

export function careerLegacy(data: CareerData, state: CareerState, fans = clubLegacy(state)) {
  const years = seasons(state);
  const { position } = state.setup;
  const service = [...fans.clubs.values()].sort((a, b) => b.apps - a.apps);
  const legend = service.find(c => c.status === "legend");
  const loyal = service.find(c => c.permanent >= 10 && c.apps >= 200 && c.affinity >= 45);
  const countries = new Set<string>();
  const performances: number[] = [];
  const ability: number[] = [];
  let medals = 0, honours = 0, individual = 0, expectations = 0;
  let caps = 0, international = 0, nationalHero = false;
  let regularYears = 0, eliteYears = 0, promotions = 0, escapes = 0, sheets = 0, regularApps = 0;
  let peak = 0, debutAt85 = Infinity, comeback = false, lowAfterPeak = Infinity;

  for (const [i, s] of years.entries()) {
    const league = data.league.get(s.league);
    const strength = clamp(1 - (league?.tier ?? 1) * 0.13, 0.55, 1);
    const involvement = Math.min(1, s.minutes / STARTER, s.apps / 20);
    const regular = s.minutes >= ROTATION && s.apps >= 10;
    const form = s.table.length ? seasonForm(position, s.minutes, s) : 0;
    // Combine the best years with accumulated service. Form already accounts
    // for minutes, position and clean sheets against that league's schedule.
    performances.push(involvement * unit(0.63 + 0.82 * form) * strength);
    if (regular) ability.push(involvement * unit((s.ovr - 60) / 31));
    peak = Math.max(peak, s.ovr);
    if (regular) {
      regularYears++;
      regularApps += s.apps;
      sheets += s.cleanSheets;
      if (league) countries.add(league.country);
      if (s.ovr >= 90) eliteYears++;
      if (s.ovr >= 85) debutAt85 = Math.min(debutAt85, s.age);
      if (s.promoted) promotions++;
      if (s.ovr >= lowAfterPeak + 5 && form >= 0) comeback = true;
    }
    if (peak - s.ovr >= 5) lowAfterPeak = Math.min(lowAfterPeak, s.ovr);

    const previous = years[i - 1];
    // Older saves have no preseason projection. Use last year's finish only
    // for the same club in the same division. Never backfill from today's rank.
    const size = s.table.length;
    const expected = s.expectedPlace ?? (previous?.club === s.club && previous.league === s.league &&
      previous.table.length === size ? previous.place : undefined);
    const gain = expected && size > 1 ? unit((expected - s.place) / (size - 1)) : 0;
    const survival = !!(league?.down && expected && expected > size - league.down &&
      !s.relegated && s.place <= size - league.down && regular && form >= 0);
    if (survival) escapes++;
    if (regular) {
      // Give title favourites some credit for delivering, and much more
      // to a player who lifts a relegation candidate into contention.
      expectations += (0.4 * Number(s.title) + 0.45 * Number(s.promoted) +
        0.9 * Number(survival) + gain * (s.title ? 6 : 2.6)) * involvement * unit(0.85 + form);
      honours += strength * involvement * (s.title ? 1.9 + 2 * gain : s.promoted ? 0.85 : s.place <= 3 ? 0.32 : 0);
      if (s.title) medals++;
    }
    for (const cup of s.cups ?? []) {
      if (cup.winner !== s.club || !cup.apps) continue;
      const value = cupValue[cup.name] ?? strength;
      const share = Math.min(1, cup.apps / 3);
      honours += value * share;
      if (cup.apps >= 2) medals++;
      if (value >= 3) expectations += 0.65 * share;
    }
    for (const award of s.awards ?? []) {
      individual += award.kind === "scorer" ? (cupValue[award.competition] ? 1.25 : strength) : 3;
    }
    if (s.international?.apps) {
      caps += s.international.apps;
      const run = internationalRun(s, state);
      international += run;
      const finals = s.tournament;
      if (finals && finals.apps >= 3 && (finals.won || run >= 3)) nationalHero = true;
    }
  }

  const raw = {
    performance: 17 * best(performances, 8) + 8 * unit(sum(performances) / 12),
    ability: 8 * unit((peak - 55) / 38) + 7 * best(ability, 6),
    club: honours,
    international: 8 * unit(caps / 100) + international,
    awards: individual,
    expectations,
    loyalty: Math.max(0, ...service.map(c => 3 * unit(c.affinity / 85) + 2 * unit(c.permanent / 10))),
    longevity: 5 * unit(regularYears / 18),
  };
  const points = {} as Record<keyof typeof legacyWeights, number>;
  for (const key of Object.keys(legacyWeights) as (keyof typeof legacyWeights)[]) {
    points[key] = Math.round(clamp(raw[key], 0, legacyWeights[key]));
  }
  const score = sum(Object.values(points));
  const badges: string[] = [];
  if (legend) badges.push("legend");
  if (escapes >= 3) badges.push("saviour");
  if (promotions >= 2) badges.push("promotion");
  if (nationalHero || caps >= 100) badges.push("hero");
  if (eliteYears >= 4) badges.push("superstar");
  if (medals >= 10) badges.push("winner");
  if (debutAt85 <= 20) badges.push("wonderkid");
  if (Number.isFinite(debutAt85) && debutAt85 >= 28) badges.push("late");
  if (comeback) badges.push("comeback");
  if (PROFILES[PROFILE[position]].cleanSheets && sheets >= 100 && sheets >= regularApps * CLEAN_SHEET_RATE) badges.push("wall");
  if (countries.size >= 5) badges.push("globetrotter");
  if (loyal) badges.push("servant");
  for (const badge of fans.distinctions) {
    if (badge !== "legend" && !(badge === "journeyman" && countries.size >= 5)) badges.push(badge);
  }
  return { score, tier: legacyTier(score), points, badges, legendClub: legend?.club, loyalClub: loyal?.club };
}
