import type { CompetitionCode } from "../../config/leagues.ts";

/**
 * FootSimu Career (issue #267): every domestic league's strength in tiers below the Premier League (0), on the scale
 * of the continental competitions' LEAGUE_TIERS (src/lib/continental.ts: one tier = ×0.85 attack, ÷0.85 defence).
 * "existing": LEAGUE_TIERS' own value (a test keeps them equal); "proposed": a starting value for a league
 * LEAGUE_TIERS doesn't rate, a judgement call to be tuned with `node scripts/career-balance.ts`.
 */
export type TierSource = "existing" | "proposed";

export const CAREER_TIERS: Readonly<Record<string, { tier: number; source: TierSource }>> = {
  PL: { tier: 0, source: "existing" },
  PD: { tier: 0.25, source: "existing" },
  BL1: { tier: 0.35, source: "existing" },
  SA: { tier: 0.35, source: "existing" },
  FL1: { tier: 0.6, source: "existing" },
  PPL: { tier: 0.9, source: "existing" },
  DED: { tier: 1, source: "existing" },
  ELC: { tier: 1.4, source: "existing" },
  SD: { tier: 1.5, source: "existing" },
  BL2: { tier: 1.5, source: "existing" },
  SB: { tier: 1.6, source: "existing" },
  FL2: { tier: 1.8, source: "existing" },
  DJL: { tier: 2.4, source: "existing" },
  BSA: { tier: 0.9, source: "existing" },
  BSB: { tier: 2.1, source: "existing" },
  EL1: { tier: 2.3, source: "proposed" },
  EL2: { tier: 3.0, source: "proposed" },
  SPFL: { tier: 1.5, source: "proposed" },
  TSL: { tier: 1.1, source: "proposed" },
  BPL: { tier: 0.9, source: "proposed" },
  GSL: { tier: 1.7, source: "proposed" },
  ABL: { tier: 1.5, source: "proposed" },
  BSC: { tier: 3.0, source: "proposed" },
  MLS: { tier: 1.3, source: "proposed" },
  ARG: { tier: 1.1, source: "proposed" },
  PN: { tier: 2.8, source: "proposed" },
  CHI: { tier: 1.9, source: "proposed" },
  COL: { tier: 1.7, source: "proposed" },
  COLB: { tier: 3.0, source: "proposed" },
  URU: { tier: 1.9, source: "proposed" },
  PAR: { tier: 2.0, source: "proposed" },
  MX: { tier: 1.2, source: "proposed" },
  ECU: { tier: 1.9, source: "proposed" },
  PER: { tier: 2.4, source: "proposed" },
  J1: { tier: 1.4, source: "proposed" },
  SPL: { tier: 1.5, source: "proposed" },
} satisfies Partial<Record<CompetitionCode, { tier: number; source: TierSource }>>;
