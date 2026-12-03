import type { Zone, ZoneKind } from "../config/leagues.ts";
import type { TeamId } from "./types.ts";

/*
 * Continental berths that move a league's places (issue #195): a domestic cup's winner or finalists and the continental
 * champion qualify for next season's Libertadores whatever the table says, and their places pass down it. A pure
 * function of a final (or current) table, the clubs holding those berths and the league's rules; the tables, the
 * Chances tab, the club pages and every Monte Carlo run use its output alone.
 *
 * The rules (CBF / CONMEBOL as of 2026, confirmed by Jorge on issue #195):
 * - The table's places run, from the top: group stage (G), qualifying (Q), Sul-Americana (S), each a block of places.
 *   The Sul-Americana block always starts right after the last Libertadores place and keeps its size: every berth
 *   freed by a club that qualified another way, wherever that club sits, cascades down through the three blocks.
 * - A berth holder in the relegation zone stays there (red) but frees its berths all the same (`freezeRelegated`, #216):
 *   it can't use them for itself, so each one opens a place exactly like the berth of a holder in the group stage
 *   (a cup finalist in the Z4 pushes the block down by one). Its row stays red and out of the legend's ranges.
 * - A holder already in a group-stage place by the table keeps that place, and each of its berths opens one more place:
 *   a cup berth upgrades the next place (the group stage grows by one, the rest shift down), the continental champion's
 *   opens a place behind the last qualifying one (the qualifying block grows by one).
 * - Any other holder goes into the group stage (its row blue) and is taken out of the table's order: the places from
 *   its own down pass to the clubs below it (in a qualifying or Sul-Americana place, the next club takes it; below the
 *   Sul-Americana places, nothing moves). It uses one berth for itself (a cup berth first); another opens one more
 *   place, as above.
 * Holders are taken from the top of the table down, so a holder lifted into the group stage by the berths of the clubs
 * above it counts as being there by the table.
 */

/** A route into next season's Libertadores that isn't the table. */
export type BerthKind = "cup" | "continental";

export interface Berth {
  teamId: TeamId;
  kind: BerthKind;
}

export interface BerthRules {
  /** The table's places before any berth: one zone of each kind it moves (group stage, qualifying, second competition). */
  group: ZoneKind;
  qualifying: ZoneKind;
  second: ZoneKind;
  /** A holder in the relegation zone stays there (red) and its berths free places for the clubs below (the Brasileirão's rule). */
  freezeRelegated: boolean;
}

/** The Brasileirão's (CONMEBOL's names for the places). */
export const LIBERTADORES_RULES: BerthRules = { group: "libertadores", qualifying: "libertadoresQualifying", second: "sudamericana", freezeRelegated: true };

export interface Reallocation {
  /** Each club's zone (none for a club without one). */
  zoneOf: Map<TeamId, ZoneKind>;
  /** The places each zone covers now, for the legend and the Chances tab ("1st–5th"); relegation as the table's. */
  zones: Zone[];
  /** Holders in the group stage by a berth, not by their place: their row is blue whatever it says. */
  lifted: TeamId[];
  /** Holders in the relegation zone: they stay red, their berths free places for the table. */
  held: TeamId[];
}

const zoneSize = (zones: readonly Zone[], kind: ZoneKind) => zones.filter((z) => z.kind === kind).reduce((n, z) => n + z.to - z.from + 1, 0);

/**
 * The places after the berths. `order` is the table, top first; `zones` the league's own places (they must start with
 * the group stage at 1st, then qualifying, then the second competition, in blocks); `berths` the berths confirmed for
 * this season (a club may hold several). No berths: the league's own places, unchanged.
 */
export function reallocateZones(order: readonly TeamId[], zones: readonly Zone[], berths: readonly Berth[], rules: BerthRules, { ranges = true }: { ranges?: boolean } = {}): Reallocation {
  const relegation = zones.filter((z) => z.kind !== rules.group && z.kind !== rules.qualifying && z.kind !== rules.second);
  const atPlace = (place: number) => relegation.find((z) => place >= z.from && place <= z.to)?.kind;
  const byClub = new Map<TeamId, BerthKind[]>();
  for (const b of berths) byClub.set(b.teamId, [...(byClub.get(b.teamId) ?? []), b.kind]);
  let group = zoneSize(zones, rules.group);
  let qualifying = zoneSize(zones, rules.qualifying);
  const second = zoneSize(zones, rules.second);
  const lifted: TeamId[] = [];
  const held: TeamId[] = [];
  // The table's order without the clubs lifted out of it.
  let rank = 0;
  const ranked = new Map<TeamId, number>();
  for (const [i, id] of order.entries()) {
    const kinds = byClub.get(id);
    const place = i + 1;
    const own = atPlace(place);
    if (!kinds) {
      ranked.set(id, ++rank);
      continue;
    }
    // Sorted: a cup berth is used first, so the continental champion's is the one that opens a qualifying place.
    const sorted = [...kinds].sort((a, b) => (a === b ? 0 : a === "cup" ? -1 : 1));
    if (rules.freezeRelegated && own === "relegation") {
      // Stays in the relegation zone, can't use a berth: every one of them opens a place for the table (#216).
      held.push(id);
      ranked.set(id, ++rank);
      for (const k of sorted) k === "cup" ? group++ : qualifying++;
      continue;
    }
    if (rank + 1 <= group) {
      // In the group stage by the table: every berth opens a place.
      ranked.set(id, ++rank);
      for (const k of sorted) k === "cup" ? group++ : qualifying++;
    } else {
      lifted.push(id);
      for (const k of sorted.slice(1)) k === "cup" ? group++ : qualifying++;
    }
  }
  const zoneOf = new Map<TeamId, ZoneKind>();
  const liftedSet = new Set(lifted);
  for (const [i, id] of order.entries()) {
    const own = atPlace(i + 1);
    // Relegation follows the real place, whatever else.
    if (own) {
      zoneOf.set(id, own);
      continue;
    }
    if (liftedSet.has(id)) {
      zoneOf.set(id, rules.group);
      continue;
    }
    const r = ranked.get(id)!;
    const kind = r <= group ? rules.group : r <= group + qualifying ? rules.qualifying : r <= group + qualifying + second ? rules.second : undefined;
    if (kind) zoneOf.set(id, kind);
  }
  // The legend's ranges: each kind from its first place to its last among the clubs ranked (a lifted club's row is
  // explained by the note, not the range). Not needed by a Monte Carlo's runs (`ranges: false`).
  if (!ranges) return { zoneOf, zones: [], lifted, held };
  const range = (kind: ZoneKind): Zone | undefined => {
    const places = order.flatMap((id, i) => (zoneOf.get(id) === kind && !liftedSet.has(id) ? [i + 1] : []));
    return places.length ? { kind, from: Math.min(...places), to: Math.max(...places) } : undefined;
  };
  const moved = [rules.group, rules.qualifying, rules.second].flatMap((k) => range(k) ?? []);
  return { zoneOf, zones: [...moved, ...relegation], lifted, held };
}
