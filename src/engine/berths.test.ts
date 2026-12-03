import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import { LIBERTADORES_RULES, reallocateZones, type Berth } from "./berths.ts";

/*
 * The Brasileirão's places after the cup and continental berths (issue #195), on Jorge's final 2026 table: clubs are
 * numbered by their place (1 Flamengo … 20 Chapecoense), so a club's id is its place.
 */
const BSA = getLeagueByCode("BSA")!;
const order = Array.from({ length: 20 }, (_, i) => i + 1);
const FLAMENGO = 1;
const PALMEIRAS = 2;
const GREMIO = 18;

/** Each place's zone, as a string per block: "G" group stage, "Q" qualifying, "S" Sul-Americana, "R" relegation, "-" none. */
const LETTER: Record<string, string> = { libertadores: "G", libertadoresQualifying: "Q", sudamericana: "S", relegation: "R" };
const zones = (berths: Berth[], table: readonly number[] = order) => {
  const r = reallocateZones(table, BSA.zones, berths, LIBERTADORES_RULES);
  return { line: table.map((id) => LETTER[r.zoneOf.get(id) ?? ""] ?? "-").join(""), ...r };
};
const BASE = "GGGGQSSSSSS-----RRRR";

describe("Brasileirão berths: the Libertadores places after the cups (issue #195)", () => {
  it("the base: 1st–4th group stage, 5th qualifying, 6th–11th Sul-Americana, 17th–20th relegation; no berth, nothing moves", () => {
    const r = zones([]);
    assert.equal(r.line, BASE);
    assert.deepEqual(r.zones, BSA.zones);
    assert.deepEqual([r.lifted, r.held], [[], []]);
  });

  it("Jorge's 2026 table: Palmeiras (2nd) won the Libertadores and is a Copa do Brasil finalist, Grêmio (18th, Z4) the other finalist (#216)", () => {
    const r = zones([
      { teamId: PALMEIRAS, kind: "cup" },
      { teamId: GREMIO, kind: "cup" },
      { teamId: PALMEIRAS, kind: "continental" },
    ]);
    // Palmeiras' two berths open two places and Grêmio, who can't use its berth in the Z4, frees a third: 1st–6th group
    // stage, 7th and 8th qualifying, the six Sul-Americana places 9th–14th. Grêmio stays red.
    assert.equal(r.line, "GGGGGGQQSSSSSS--RRRR");
    assert.deepEqual(r.zones, [
      { kind: "libertadores", from: 1, to: 6 },
      { kind: "libertadoresQualifying", from: 7, to: 8 },
      { kind: "sudamericana", from: 9, to: 14 },
      { kind: "relegation", from: 17, to: 20 },
    ]);
    assert.deepEqual(r.held, [GREMIO]);
    assert.deepEqual(r.lifted, []);
    assert.equal(r.zoneOf.get(GREMIO), "relegation");
  });

  it("a finalist in the relegation zone frees its berth even with no other holder: the whole block moves down one (#216)", () => {
    const r = zones([{ teamId: GREMIO, kind: "cup" }]);
    assert.equal(r.line, "GGGGGQSSSSSS----RRRR");
    assert.deepEqual(r.zones.slice(0, 3), [
      { kind: "libertadores", from: 1, to: 5 },
      { kind: "libertadoresQualifying", from: 6, to: 6 },
      { kind: "sudamericana", from: 7, to: 12 },
    ]);
    assert.deepEqual(r.held, [GREMIO]);
    // Both finalists in the Z4, and the champion's berth from a relegated club opens a qualifying place.
    assert.equal(zones([{ teamId: 18, kind: "cup" }, { teamId: 19, kind: "cup" }]).line, "GGGGGGQSSSSSS---RRRR");
    assert.equal(zones([{ teamId: 19, kind: "continental" }]).line, "GGGGQQSSSSSS----RRRR");
  });

  it("seven Libertadores places (a finalist and the champion above, the other finalist lifted from 10th): the Sul-Americana block keeps its six, 8th–14th with the blue row inside (#216)", () => {
    const r = zones([
      { teamId: PALMEIRAS, kind: "cup" },
      { teamId: PALMEIRAS, kind: "continental" },
      { teamId: 10, kind: "cup" },
    ]);
    assert.equal(r.line, "GGGGGQQSSGSSSS--RRRR");
    assert.deepEqual(r.lifted, [10]);
    assert.deepEqual(r.zones.slice(0, 3), [
      { kind: "libertadores", from: 1, to: 5 },
      { kind: "libertadoresQualifying", from: 6, to: 7 },
      { kind: "sudamericana", from: 8, to: 14 },
    ]);
    // A relegated finalist on top of that moves the block down by one more (the other finalist now lifted from 11th): 1st–6th, 7th–8th, 9th–15th.
    const z = zones([{ teamId: PALMEIRAS, kind: "cup" }, { teamId: PALMEIRAS, kind: "continental" }, { teamId: 11, kind: "cup" }, { teamId: GREMIO, kind: "cup" }]);
    assert.equal(z.line, "GGGGGGQQSSGSSSS-RRRR");
    assert.deepEqual(z.zones.slice(0, 3), [
      { kind: "libertadores", from: 1, to: 6 },
      { kind: "libertadoresQualifying", from: 7, to: 8 },
      { kind: "sudamericana", from: 9, to: 15 },
    ]);
  });

  it("Grêmio out of the relegation zone (14th): its own row blue, its berth not passed down too", () => {
    const table = [...order.filter((id) => id !== GREMIO).slice(0, 13), GREMIO, ...order.filter((id) => id !== GREMIO).slice(13)];
    const r = zones([{ teamId: PALMEIRAS, kind: "cup" }, { teamId: GREMIO, kind: "cup" }, { teamId: PALMEIRAS, kind: "continental" }], table);
    assert.equal(r.zoneOf.get(GREMIO), "libertadores");
    assert.equal(r.line, "GGGGGQQSSSSSSG--RRRR");
    assert.deepEqual(r.lifted, [GREMIO]);
  });

  it("one club holding two berths in a group-stage place: both open a place (the cup's the group stage, the champion's qualifying)", () => {
    assert.equal(zones([{ teamId: PALMEIRAS, kind: "continental" }, { teamId: PALMEIRAS, kind: "cup" }]).line, "GGGGGQQSSSSSS---RRRR");
    // The champion alone: a place behind the last qualifying one.
    assert.equal(zones([{ teamId: FLAMENGO, kind: "continental" }]).line, "GGGGQQSSSSSS----RRRR");
    // A cup finalist alone: the next place up to the group stage.
    assert.equal(zones([{ teamId: FLAMENGO, kind: "cup" }]).line, "GGGGGQSSSSSS----RRRR");
  });

  it("the champion in the qualifying place (5th): blue, and the place below opens (6th qualifying, the Sul-Americana places shifted)", () => {
    const r = zones([{ teamId: 5, kind: "continental" }]);
    assert.equal(r.line, "GGGGGQSSSSSS----RRRR");
    assert.deepEqual(r.lifted, [5]);
  });

  it("the champion in a Sul-Americana place (10th): blue, and one more Sul-Americana place below the last (12th)", () => {
    const r = zones([{ teamId: 10, kind: "continental" }]);
    assert.equal(r.line, "GGGGQSSSSGSS----RRRR");
    assert.deepEqual(r.zones.slice(0, 3), [
      { kind: "libertadores", from: 1, to: 4 },
      { kind: "libertadoresQualifying", from: 5, to: 5 },
      { kind: "sudamericana", from: 6, to: 12 },
    ]);
  });

  it("the champion outside every place (15th): only its row turns blue, nothing else moves", () => {
    const r = zones([{ teamId: 15, kind: "continental" }]);
    assert.equal(r.line, "GGGGQSSSSSS---G-RRRR");
    assert.deepEqual(r.zones.slice(0, 3), BSA.zones.slice(0, 3));
  });

  it("a cup finalist outside the Libertadores places and not relegated (8th): its row blue, no place passed down for its berth", () => {
    assert.equal(zones([{ teamId: 8, kind: "cup" }]).line, "GGGGQSSGSSSS----RRRR");
  });

  it("a club in the relegation zone stays red whatever it holds, and its berths free places (#216)", () => {
    const r = zones([{ teamId: 19, kind: "cup" }, { teamId: 19, kind: "continental" }]);
    assert.equal(r.line, "GGGGGQQSSSSSS---RRRR");
    assert.deepEqual(r.held, [19]);
    assert.equal(r.zoneOf.get(19), "relegation");
  });

  it("a holder lifted into the group stage by the berths above it counts as being there by the table", () => {
    // Flamengo's cup berth makes 5th group stage; 5th's own cup berth then opens the next place too.
    assert.equal(zones([{ teamId: FLAMENGO, kind: "cup" }, { teamId: 5, kind: "cup" }]).line, "GGGGGGQSSSSSS---RRRR");
  });

  it("berths of clubs not in the table are ignored", () => {
    assert.equal(zones([{ teamId: 99, kind: "cup" }]).line, BASE);
  });
});

describe("Monte Carlo with berths: each run's places counted per run (issue #195)", () => {
  it("a settled season: every run has Jorge's places; without berths no zone counts at all", async () => {
    const { runMonteCarlo, zoneChance } = await import("./montecarlo.ts");
    const { buildLeagueModel } = await import("./ratings.ts");
    const teams = order.map((id) => ({ id, name: `Club ${id}`, shortName: `C${id}`, tla: `C${id}` }));
    // No games left and none played: the table is the fallback order, 1st to 20th.
    const input = { teams, fixtures: [], fixed: {}, model: buildLeagueModel(teams, [], {}), standings: { tiebreakers: BSA.tiebreakers, fallbackOrder: order }, iterations: 50, seed: 1 };
    const berths = [{ teamId: PALMEIRAS, kind: "cup" as const }, { teamId: GREMIO, kind: "cup" as const }, { teamId: PALMEIRAS, kind: "continental" as const }];
    const result = runMonteCarlo({ ...input, berths: { berths, zones: BSA.zones, rules: LIBERTADORES_RULES } });
    const line = order.map((id) => (["libertadores", "libertadoresQualifying", "sudamericana", "relegation"] as const).map((k) => zoneChance(result, id, k)).findIndex((c) => c === 1)).map((k) => "GQSR"[k] ?? "-").join("");
    assert.equal(line, "GGGGGGQQSSSSSS--RRRR");
    assert.equal(runMonteCarlo(input).zoneCounts, undefined);
  });
});
