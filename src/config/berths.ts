import type { CompetitionCode } from "./leagues.ts";

/*
 * Continental berths won outside a league's table, and how its places pass down (issue #195). The engine is
 * src/engine/berths.ts (a pure function of the table, the berths and these rules); the berths of a season are found in
 * the cup's and the Libertadores' cached data (src/lib/berthData.ts), or given here as an override. Only the
 * Brasileirão is switched on: the other CONMEBOL leagues are written down as Jorge described them (issue #195), off,
 * until they're checked one by one. A rule change is an edit here, not new code.
 *
 * Every CONMEBOL country: the Libertadores champion qualifies for next year's Libertadores; when it already has a
 * place by its league (or its cup), the country gets one more, for the next club behind its last qualifying place in
 * the reallocation table.
 */

/** Who of a domestic cup qualifies for the Libertadores, from a season on (the latest rule whose `from` has come). */
export interface CupQualifying {
  from: number;
  who: "winner" | "finalists";
}

/** A season's berths given by hand: when the feed lags, ids don't match or nothing is cached. Club names as the league's. */
export interface BerthOverride {
  cupWinner?: string;
  /** Both finalists (the winner among them, or given apart as `cupWinner`). */
  cupFinalists?: readonly string[];
  continentalChampion?: string;
}

export interface BerthConfig {
  /** Off: written down, not applied (the table's own places stand). */
  enabled: boolean;
  /** The table the extra places are read from (Jorge's words; only "league" is computed so far). */
  reallocationTable: "league" | "annual" | "reclassification" | "cumulative";
  /** The domestic cup on FootSimu whose winner or finalists qualify, and since when (none: not on the site). */
  cup?: { code: string; qualifying: readonly CupQualifying[] };
  /** A holder in the relegation zone stays there (red) and its berths free places for the clubs below (the Brasileirão's rule, #216; not assumed elsewhere). */
  freezeRelegated: boolean;
  /** Berths by season (the year the league's season is named after), used when nothing is found in the data. */
  override?: Readonly<Record<number, BerthOverride>>;
  /** What's known and what isn't (issue #195's uncertainties), for whoever switches it on. */
  notes?: string;
}

export const BERTHS: Partial<Record<CompetitionCode, BerthConfig>> = {
  // Brazil (CBF, as of 2026): the Série A table's places grow (G-6 becomes G-7, G-8). From 2026 both Copa do Brasil
  // finalists qualify for the next Libertadores; before, the winner only. A club in the Z4 keeps its red row and its
  // berths free places all the same (#216). The Copa Sudamericana champion's berth isn't applied (not confirmed).
  BSA: {
    enabled: true,
    reallocationTable: "league",
    cup: {
      code: "CDB",
      qualifying: [
        { from: 0, who: "winner" },
        { from: 2026, who: "finalists" },
      ],
    },
    freezeRelegated: true,
  },
  // Argentina: the next club in the Tabla Anual. The Copa Argentina (CAR) is on the site.
  ARG: { enabled: false, reallocationTable: "annual", cup: { code: "CAR", qualifying: [{ from: 0, who: "winner" }] }, freezeRelegated: false },
  // Colombia: the next in the Reclasificación (the full year's table). The Copa BetPlay isn't on the site.
  COL: { enabled: false, reallocationTable: "reclassification", freezeRelegated: false },
  // Chile: the league's places shift down the Primera table; a vacated Copa Chile place goes to the cup's runner-up or
  // the next league finisher (not settled). The Copa Chile isn't on the site.
  CHI: { enabled: false, reallocationTable: "league", freezeRelegated: false, notes: "Copa Chile fallback (runner-up or next league finisher) not settled." },
  // Uruguay: the next in the Tabla Anual (Apertura, Intermedio and Clausura). The championship play-off is approximate.
  URU: { enabled: false, reallocationTable: "annual", freezeRelegated: false },
  // Ecuador: the next in the LigaPro cumulative table (or the Copa Ecuador runner-up when the cup's place is vacated).
  ECU: { enabled: false, reallocationTable: "cumulative", freezeRelegated: false, notes: "Which table is the cumulative one, and the Copa Ecuador fallback, are not settled." },
  // Paraguay: the next in the Tabla Acumulada (Apertura and Clausura).
  PAR: { enabled: false, reallocationTable: "cumulative", freezeRelegated: false },
  // Peru: the next in the Tabla Acumulada (Apertura and Clausura). Its Libertadores places also come from a play-off.
  PER: { enabled: false, reallocationTable: "cumulative", freezeRelegated: false },
};

/** A league's berth rules when they're switched on. */
export const berthConfig = (code: string): BerthConfig | undefined => {
  const config = BERTHS[code as CompetitionCode];
  return config?.enabled ? config : undefined;
};

/** Who of the cup qualifies in a season: the latest rule whose `from` has come. */
export const cupQualifiesIn = (config: BerthConfig, year: number): CupQualifying["who"] | undefined =>
  config.cup?.qualifying.filter((q) => q.from <= year).sort((a, b) => b.from - a.from)[0]?.who;
