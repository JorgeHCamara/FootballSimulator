import assert from "node:assert/strict";
import { test } from "node:test";
import { continentalPlaces as worldPlaces } from "../../engine/continentalSlots.ts";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { continentalPlaces } from "./continental.ts";
import { continentalZones, cupGap, knockout, leagueFinish, qualifiers } from "./competitions.ts";
import { parseCareerData } from "./data.ts";
import { careerDataForSave, type Runs } from "./evolution.ts";
import { choose, newCareer, seasons } from "./game.ts";
import { reconcile } from "./storage.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const career = choose(data, newCareer(data, {
  name: "Test", number: 9, foot: "right", position: "ST", country: "England", speed: "intense", seed: 56,
}), 0);
const year = seasons(career)[0]!;
const fields = qualifiers(year);
const world = careerDataForSave(data, career);
const cl = "Champions League";

test("only Libertadores halves the part of the strength gap beyond eight Overall", () => {
  for (const sign of [-1, 1]) {
    for (const [gap, adjusted] of [[0, 0], [7, 7], [8, 8], [8.5, 8.25], [20, 14], [30, 19]] as const) {
      assert.equal(cupGap("Libertadores", sign * gap), sign * adjusted);
      for (const other of [cl, "Europa League", "Conference League", "Sudamericana", "FA Cup"])
        assert.equal(cupGap(other, sign * gap), sign * gap);
    }
  }
});

test("Brazil's seven and six places agree across fields, tables and expectations, with My World unchanged", () => {
  assert.equal(worldPlaces("BSA"), 11);
  assert.equal(continentalPlaces("BSA"), 13);
  assert.equal(fields.get("Libertadores")!.length, 37);
  const brazil = year.leagues!.BSA!.table.map(r => r[0]);
  for (const [i, club] of brazil.entries()) {
    const expected = i < 7 ? "Libertadores" : i < 13 ? "Sudamericana" : undefined;
    const actual = [...fields].filter(([, ids]) => ids.includes(club)).map(([name]) => name);
    assert.deepEqual(actual, expected ? [expected] : []);
    const finish = leagueFinish("BSA", i + 1, brazil.length, 4);
    assert.equal(finish.kind === "qualified" ? finish.competition : undefined, expected);
  }
  const runs: Runs = new Map();
  knockout(world, career, year, "Libertadores", fields.get("Libertadores")!, runs);
  assert.equal(runs.size, 37);
  assert.equal([...runs.values()].filter(r => r.round === 64).length, 5);
});

test("old finishes retain the places they earned and old single games survive two reloads", () => {
  const old = structuredClone(career);
  const previous = seasons(old)[0]!;
  delete previous.continentalFormat;
  const cup = previous.cups![0]!;
  cup.name = cl;
  cup.games = [{ opponent: 86, round: 8, gf: 2, ga: 2, won: false }];
  const saved = JSON.parse(JSON.stringify(old));
  const restored = reconcile(data, reconcile(data, saved));
  const record = seasons(restored)[0]!;
  assert.deepEqual(record.cups, previous.cups);
  const legacy = qualifiers(record);
  assert.equal(legacy.get("Libertadores")!.length, 35);
  assert.ok(legacy.get("Sudamericana")!.includes(record.leagues!.BSA!.table[5]![0]));
  assert.deepEqual(continentalZones("BSA", true).map(z => z.to), [5, 11]);
  let next = restored;
  for (let i = 0; i < 5 && seasons(next).length === 1; i++) next = choose(data, next, 0);
  assert.equal(seasons(next).length, 2);
  assert.equal(qualifiers(seasons(next).at(-1)).get("Libertadores")!.length, 37);
  assert.deepEqual(seasons(next)[0]!.cups, record.cups);
});

test("both clubs see mirrored legs, one aggregate decision and independent appearances", () => {
  const entrants = fields.get(cl)!;
  const seen = new Set<number>();
  let tied = 0, drawnLeg = 0, comeback = 0, splitApps = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const state = { ...career, setup: { ...career.setup, seed } };
    const runs: Runs = new Map();
    const background = knockout(world, state, { ...year, club: -1 }, cl, entrants, runs);
    const cups = new Map(entrants.map(club => {
      const player = { ...year, club, minutes: 0.5 };
      const cup = knockout(world, state, player, cl, entrants, new Map());
      assert.equal(cup.winner, background.winner);
      assert.deepEqual(cup, knockout(world, state, player, cl, entrants));
      return [club, cup];
    }));
    for (const [id, cup] of cups) {
      const games = cup.games;
      const last = games.at(-1)!;
      assert.equal(runs.get(id)!.round, id === cup.winner ? 1 : last.round);
      const played = games.filter(g => g.appeared !== false);
      assert.ok(cup.goals + cup.assists <= played.reduce((n,g) => n + g.gf, 0));
      assert.ok(cup.apps <= played.length && cup.apps >= games.filter(g => g.appeared).length);
      for (const [i, g] of games.entries()) {
        assert.equal(!!g.leg, [16,8,4].includes(g.round));
        const other = cups.get(g.opponent)!.games.filter(h => h.round === g.round && h.leg === g.leg);
        assert.equal(other.length, 1);
        assert.deepEqual([other[0]!.opponent, other[0]!.gf, other[0]!.ga], [id,g.ga,g.gf]);
        if (g.leg !== 2) {
          assert.equal(g.aggregate, undefined);
          continue;
        }
        seen.add(g.round);
        const first = games[i-1]!;
        assert.equal(first.leg, 1);
        assert.equal(first.opponent, g.opponent);
        const total = g.aggregate!;
        assert.equal(total.gf, first.gf + g.gf);
        assert.equal(total.ga, first.ga + g.ga);
        assert.equal(total.advanced, i < games.length - 1);
        assert.equal(other[0]!.aggregate!.advanced, !total.advanced);
        if (total.gf === total.ga) tied++;
        else assert.equal(total.advanced, total.gf > total.ga);
        if (first.appeared !== g.appeared) splitApps++;
        if (g.gf === g.ga && total.gf !== total.ga) drawnLeg++;
        if (total.advanced && g.gf < g.ga) comeback++;
      }
    }
  }
  assert.deepEqual(seen, new Set([4,8,16]));
  assert.ok(tied && drawnLeg && comeback && splitApps);
});

test("a full-time goalkeeper earns a clean sheet for each scoreless leg, regardless of the tie", () => {
  const field = fields.get(cl)!;
  const keeper = { ...career, setup: { ...career.setup, position: "GK" as const } };
  let cleanLegs = 0;
  for (const club of field) {
    const cup = knockout(world, keeper, { ...year, club, minutes: 0.85 }, cl, field, new Map());
    assert.equal(cup.apps, cup.games.length);
    assert.equal(cup.cleanSheets, cup.games.filter(g => g.ga === 0).length);
    cleanLegs += cup.games.filter(g => g.leg && g.ga === 0).length;
  }
  assert.ok(cleanLegs > 0);
});
