import { berthConfig, cupQualifiesIn, type BerthConfig } from "../config/berths.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import type { RealCupTie } from "../engine/cup.ts";
import { LIBERTADORES_RULES, type Berth, type BerthRules } from "../engine/berths.ts";
import { realChampion } from "../engine/playoffs.ts";
import type { Fixture, Team, TeamId } from "../engine/types.ts";

/*
 * A season's berth holders (issue #195), from what's already known: the cup's real ties and the Libertadores' real
 * games, as the site already has them cached (src/lib/berthData.ts reads them, cache-only), or the config's override.
 * Pure: tested without data.
 */

export type BerthReason = "cupWinner" | "cupFinalist" | "continentalChampion";

export interface BerthHolder {
  teamId: TeamId;
  reason: BerthReason;
}

/** What the cached data says, when it's there: the cup's season and real ties, the Libertadores' season and games. */
export interface BerthSources {
  cup?: { season: string; teams: readonly Team[]; real: readonly RealCupTie[] };
  /** `settled`: every knockout tie listed and the final decided (indexPolicy's seasonSettled), so the last game is the final. */
  continental?: { season: string; teams: readonly Team[]; postseason: readonly Fixture[]; settled: boolean };
}

const normal = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** A club of another competition's data as the league's: by id (ESPN's are shared), else by name. */
function toLeagueClub(id: TeamId, from: readonly Team[], league: readonly Team[]): TeamId | undefined {
  if (league.some((t) => t.id === id)) return id;
  const name = from.find((t) => t.id === id)?.name;
  return name ? byName(name, league) : undefined;
}
const byName = (name: string, league: readonly Team[]) => league.find((t) => normal(t.name) === normal(name) || normal(t.shortName) === normal(name))?.id;

/** A two-club tie's winner once it's decided (both legs played, on aggregate, then penalties). */
const tieWinner = (tie: RealCupTie): TeamId | null => (tie.legs.length && tie.legs.every((l) => l.result) ? realChampion(tie.legs) : null);

/** The cup's finalists (from the final, or both semi-finals once decided) and its winner, when known. */
export function cupFinal(real: readonly RealCupTie[]): { finalists?: [TeamId, TeamId]; winner?: TeamId } {
  const final = real.find((t) => t.round === "final");
  if (final) {
    const winner = tieWinner(final);
    return { finalists: [final.homeId, final.awayId], ...(winner !== null ? { winner } : {}) };
  }
  const semis = real.filter((t) => t.round === "semiFinals").map(tieWinner);
  return semis.length === 2 && semis.every((w) => w !== null) ? { finalists: [semis[0]!, semis[1]!] } : {};
}

/**
 * The league's berth holders in season `year` (the year its season is named after): the cup's winner or finalists
 * (as the config's rule for that year says) and the Libertadores champion, those of them in the league's table. Data
 * from another season is ignored; for each route the data says nothing about, the season's override is used.
 */
export function berthHolders(config: BerthConfig, year: number, league: readonly Team[], sources: BerthSources): BerthHolder[] {
  const out: BerthHolder[] = [];
  const override = config.override?.[year];
  const who = cupQualifiesIn(config, year);
  if (config.cup && who) {
    const cup = sources.cup && sources.cup.season === String(year) ? sources.cup : undefined;
    const known = cup ? cupFinal(cup.real) : {};
    const map = (id: TeamId) => toLeagueClub(id, cup!.teams, league);
    let winner = known.winner !== undefined ? map(known.winner) : undefined;
    let finalists = known.finalists ? known.finalists.map(map) : undefined;
    // Nothing known yet from the data (another season, nothing cached, the feed behind): the override, if any.
    if (known.winner === undefined && !known.finalists && override) {
      winner = override.cupWinner ? byName(override.cupWinner, league) : undefined;
      finalists = override.cupFinalists?.map((n) => byName(n, league));
    }
    if (who === "winner") {
      if (winner !== undefined) out.push({ teamId: winner, reason: "cupWinner" });
    } else {
      for (const id of new Set([...(finalists ?? []), ...(winner !== undefined ? [winner] : [])])) {
        if (id !== undefined) out.push({ teamId: id, reason: id === winner ? "cupWinner" : "cupFinalist" });
      }
    }
  }
  // The Libertadores champion: once its knockout is settled (every tie listed and the final decided).
  const lib = sources.continental && sources.continental.season === String(year) && sources.continental.settled ? sources.continental : undefined;
  const found = lib ? realChampion(lib.postseason) : null;
  const champion = found !== null ? toLeagueClub(found, lib!.teams, league) : override?.continentalChampion ? byName(override.continentalChampion, league) : undefined;
  if (champion !== undefined) out.push({ teamId: champion, reason: "continentalChampion" });
  return out;
}

/** The engine's berths: a cup's winner or finalist holds a cup berth, the continental champion its own. */
export const toBerths = (holders: readonly BerthHolder[]): Berth[] => holders.map((h) => ({ teamId: h.teamId, kind: h.reason === "continentalChampion" ? "continental" : "cup" }));

/** A league's berth rules (the Libertadores' places, its own relegation rule), when its places move with berths. */
export function berthRules(league: Pick<LeagueConfig, "code">): BerthRules | undefined {
  const config = berthConfig(league.code);
  return config ? { ...LIBERTADORES_RULES, freezeRelegated: config.freezeRelegated } : undefined;
}

/** What a Monte Carlo needs to apply a season's berths to each run (MonteCarloInput.berths), or undefined. */
export function berthSetup(league: Pick<LeagueConfig, "code" | "zones">, holders: readonly BerthHolder[] | undefined): { berths: Berth[]; zones: LeagueConfig["zones"]; rules: BerthRules } | undefined {
  const rules = berthRules(league);
  return rules && holders?.length ? { berths: toBerths(holders), zones: league.zones, rules } : undefined;
}
