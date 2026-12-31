// Server only. The browser receives just this competition's reviewed fallback.
import type { LeagueConfig } from "../config/leagues.ts";
import schedules from "../data/registry/fixtures2027.json" with { type: "json" };
import { rosterTeams } from "./clubRegistry.ts";
import { statePublication } from "./statePublication.ts";
import BRSP from "../data/seasons/BRSP/2027.json" with { type: "json" };
import BRSPOverrides from "../data/overrides/BRSP.json" with { type: "json" };
import BRRJ from "../data/seasons/BRRJ/2027.json" with { type: "json" };
import BRRJOverrides from "../data/overrides/BRRJ.json" with { type: "json" };
import BRRS from "../data/seasons/BRRS/2027.json" with { type: "json" };
import BRRSOverrides from "../data/overrides/BRRS.json" with { type: "json" };
import BRMG from "../data/seasons/BRMG/2027.json" with { type: "json" };
import BRMGOverrides from "../data/overrides/BRMG.json" with { type: "json" };
import BRSC from "../data/seasons/BRSC/2027.json" with { type: "json" };
import BRSCOverrides from "../data/overrides/BRSC.json" with { type: "json" };
import BRAL from "../data/seasons/BRAL/2027.json" with { type: "json" };
import BRALOverrides from "../data/overrides/BRAL.json" with { type: "json" };
import BRPR from "../data/seasons/BRPR/2027.json" with { type: "json" };
import BRPROverrides from "../data/overrides/BRPR.json" with { type: "json" };
import BRBA from "../data/seasons/BRBA/2027.json" with { type: "json" };
import BRBAOverrides from "../data/overrides/BRBA.json" with { type: "json" };
import BRCE from "../data/seasons/BRCE/2027.json" with { type: "json" };
import BRCEOverrides from "../data/overrides/BRCE.json" with { type: "json" };
import BRGO from "../data/seasons/BRGO/2027.json" with { type: "json" };
import BRGOOverrides from "../data/overrides/BRGO.json" with { type: "json" };
import BRPE from "../data/seasons/BRPE/2027.json" with { type: "json" };
import BRPEOverrides from "../data/overrides/BRPE.json" with { type: "json" };

const seeds: Record<string, { season: unknown; overrides: unknown }> = {
  BRSP: { season: BRSP, overrides: BRSPOverrides },
  BRRJ: { season: BRRJ, overrides: BRRJOverrides },
  BRRS: { season: BRRS, overrides: BRRSOverrides },
  BRMG: { season: BRMG, overrides: BRMGOverrides },
  BRSC: { season: BRSC, overrides: BRSCOverrides },
  BRAL: { season: BRAL, overrides: BRALOverrides },
  BRPR: { season: BRPR, overrides: BRPROverrides },
  BRBA: { season: BRBA, overrides: BRBAOverrides },
  BRCE: { season: BRCE, overrides: BRCEOverrides },
  BRGO: { season: BRGO, overrides: BRGOOverrides },
  BRPE: { season: BRPE, overrides: BRPEOverrides },
};

export function stateSeed(league: LeagueConfig, pair = seeds[league.code]) {
  const seasonKey = league.code + ":2027";
  const registry: Record<string, { games: (string | number)[][] }> = schedules;
  const schedule = registry[seasonKey];
  if (!league.estadual || !schedule || !pair) throw new Error("Unknown state season " + seasonKey);
  const fixtures = schedule.games.map(row => {
    const [id, homeId, awayId, matchday] = row as [number, number, number, number, string];
    return { id, matchday, homeId, awayId };
  });
  return statePublication(league, { seasonKey, seasonYear: 2027, teams: rosterTeams(league.code, 2027), fixtures }, JSON.stringify(pair));
}
