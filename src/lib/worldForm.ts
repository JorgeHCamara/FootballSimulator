import { worldDepths } from "./worldEvolution.ts";
import { EVOLVING_NOISE } from "../engine/clubEvolution.ts";
import { sampleNormal } from "../engine/match.ts";
import { ratingNoiseSd } from "../engine/montecarlo.ts";
import type { LeagueModel, TeamStrength } from "../engine/ratings.ts";
import { createRng, type Rng } from "../engine/rng.ts";
import { historicalLift } from "./clubStrength.ts";
import type { Fixture, ResultMap, Team, TeamId } from "../engine/types.ts";
import type { DivisionSeason, World } from "./myWorld.ts";
import { SEASON_RATING_NOISE } from "./seasonNoise.ts";
import { divisionCountry } from "./worldCountries.ts";

/*
 * A My World season's form: what the leagues (src/lib/myWorld.ts) and the
 * cups (src/lib/worldCups.ts) share. Each club's rating takes the evolving
 * squad's rating noise once per season, from the season's own random
 * stream, so leagues and cups share the same baseline. League fixtures also
 * reflect the results known when the user simulates the remaining games.
 */

/**
 * How much weaker a division is than the one above, for a game between clubs
 * of different divisions (the cups, Germany's relegation play-off): one tier
 * down multiplies a club's attack by WORLD_TIER_STEP and its defence (goals
 * conceded) by 1 / WORLD_TIER_STEP. Steeper than the site's cup pages' scale
 * (TIER_STEP in src/engine/cupModel.ts): on that one a top second-division
 * club rated above an average top-division one, and over ten seasons a
 * quarter of the FA Cups went to the Championship and a sixth of the other
 * cups to the second division, where in real life every winner of these cups
 * for decades came from the top division. Chosen with
 * scripts/my-world-seasons.ts (npm run world:seasons), which reports who wins
 * the cups: at 0.65 the top division wins 93–97% of the FA Cups, EFL Cups,
 * Copas del Rey and DFB-Pokals over ten seasons (68–84% at 0.85), and the
 * Bundesliga's 16th stays up in about 58% of the relegation play-offs (33%
 * at 0.85; about two in three in real life since 2009).
 */
export const WORLD_TIER_STEP = 0.65;
/** A club's strength scaled `tier` divisions down (negative: up) on the world's scale. */
export const worldTierStrength = (tier: number): TeamStrength => ({ attack: WORLD_TIER_STEP ** tier, defence: WORLD_TIER_STEP ** -tier });

/** A season's own random stream: the same world and season always play out the same way. */
export const seasonRng = (world: Pick<World, "seed" | "year">, salt: number) =>
  createRng((world.seed ^ Math.imul(world.year + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0);

/** A world's club as the engine's team. */
export const teamOf = (world: Pick<World, "clubs">, id: TeamId): Team => {
  const c = world.clubs[id]!;
  return { id, name: c.name, shortName: c.shortName, tla: c.tla, ...(c.crest ? { crest: c.crest } : {}) };
};

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Keep the season draw stable. Results only adjust the remaining league
 * fixtures, without feeding the history bonus back into next year's levels. */
function currentForm(fixtures: readonly Fixture[], results: ResultMap) {
  const form = new Map<number, { games: number; margin: number; points: number }>();
  const record = (id: number, margin: number) => {
    const row = form.get(id) ?? { games: 0, margin: 0, points: 0 };
    row.games++;
    row.margin += Math.max(-4, Math.min(4, margin));
    row.points += margin > 0 ? 3 : margin === 0 ? 1 : 0;
    form.set(id, row);
  };
  for (const f of fixtures) {
    const score = results[f.id];
    if (!score || f.homeId <= 0 || f.awayId <= 0) continue;
    record(f.homeId, score.home - score.away);
    record(f.awayId, score.away - score.home);
  }
  return form;
}

/**
 * A division's form this season: each club's rating with seasonal
 * rating noise (less for the games the season started with already played),
 * drawn once from the season's own random stream, so it is the same however
 * the season is played. `rng`: that stream, past the noise (playSeason draws
 * the rest of the season's games from it).
 */
export function divisionForm(world: World, d: DivisionSeason, index: number, fixtures: readonly Fixture[] = [], results: ResultMap = {},
  competition: "league" | "cup" = "league"): { model: LeagueModel; rng: Rng } {
  const rng = seasonRng(world, index);
  const played = new Map<TeamId, number>();
  for (const g of d.games ?? []) if (g[4] !== null && g[5] !== null) for (const id of [g[2], g[3]]) played.set(id, (played.get(id) ?? 0) + 1);
  const form = currentForm(fixtures, results);
  const tier = world.divisions.filter((x, j) => j < index && divisionCountry(x.code) === divisionCountry(d.code)).length;
  const strengths = new Map<TeamId, TeamStrength>();
  const depths = worldDepths(world, d, competition);
  for (const id of d.clubs) {
    const [attack, defence] = world.ratings[id] ?? [1, 1];
    const depth = depths?.get(id);
    const sd = ratingNoiseSd(depth?.noise ?? EVOLVING_NOISE, SEASON_RATING_NOISE.k, played.get(id) ?? 0);
    const heritage = (world.clubs[id]?.heritage ?? 0) / 100;
    const level = 0.5 * Math.log(attack / defence);
    // Legacy worlds phase out the old lift. A shared seed already accounts for history.
    const history = world.evolution?.dataset ? 0 : Math.max(0, 1 - world.history.length / 5) *
      historicalLift(heritage, level + tier * Math.log(WORLD_TIER_STEP));
    // Shrink small samples. Live ratings already include real results, so
    // blend toward observed form rather than adding the full signal twice.
    const row = form.get(id);
    const weight = row ? row.games / (row.games + 10) : 0;
    const observed = row ? (0.12 * row.margin + 0.15 * (row.points - 1.37 * row.games)) / row.games : level;
    const residual = Math.max(-0.3, Math.min(0.3, observed - level));
    const adjustment = (depth?.edge ?? 0) + 0.35 * (1 - weight) * history + 0.5 * weight * residual;
    strengths.set(id, {
      attack: attack * Math.exp(adjustment + sd * sampleNormal(rng)),
      defence: defence * Math.exp(-adjustment + sd * sampleNormal(rng)),
    });
  }
  const p = world.params[d.code];
  return { model: { avgHomeGoals: p.avgHomeGoals, avgAwayGoals: p.avgAwayGoals, strengths, ...(p.rho ? { rho: p.rho } : {}) }, rng };
}

/** Every league club's form this season (divisionForm), with its division's tier in its country (0 the top division), for the cups' model. */
export function seasonStrengths(world: World): Map<TeamId, TeamStrength & { tier: number }> {
  const out = new Map<TeamId, TeamStrength & { tier: number }>();
  world.divisions.forEach((d, i) => {
    const tier = world.divisions.filter((x, j) => j < i && divisionCountry(x.code) === divisionCountry(d.code)).length;
    for (const [id, s] of divisionForm(world, d, i, [], {}, "cup").model.strengths) out.set(id, { attack: s.attack, defence: s.defence, tier });
  });
  return out;
}
