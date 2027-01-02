import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import index from "../data/squadIndex.json" with { type: "json" };
import { buildCareerData } from "./career/buildData.ts";
import { parseCareerData } from "./career/data.ts";
import { clubById } from "./clubRegistry.ts";
import { squadFile } from "./squadFiles.ts";
import { fitRatings, positions, seasonSquad, type CountrySquads, type Player } from "./squads.ts";
import { worldSquadId, worldSquadSeason } from "./worldSquad.ts";
import { createWorld, playSeason, startNextSeason } from "./myWorld.ts";
import { worldStartPack } from "./myWorldStart.ts";
import { worldQuality } from "./worldQuality.ts";

test("country files have unique registry keys, slim rows and the displayed opening club quality", () => {
  const career = parseCareerData(buildCareerData(), "test");
  const quality = new Map([...career.club.values()].map(c => [c.canonical ?? c.id, Math.round(c.q)]));
  const seen = new Set<number>();
  const nationalities = new Set<string>();
  for (const [country, ids] of Object.entries(index)) {
    const path = squadFile(ids[0]!)!;
    assert.ok(path.endsWith("/" + country + ".json"));
    const squads: CountrySquads = JSON.parse(readFileSync("public" + path, "utf8"));
    assert.deepEqual(Object.keys(squads).map(Number), ids);
    for (const id of ids) {
      assert.ok(!seen.has(id) && clubById(id));
      seen.add(id);
      const players = squads[id]!;
      assert.ok(players.length > 0);
      for (const p of players) {
        assert.equal(p.length, 5);
        assert.ok(p[0].trim() && p[1] > 0 && /^[A-Z]{2,3}$/.test(p[2]) && positions.includes(p[3]));
        assert.ok(Number.isInteger(p[4]) && p[4] >= 1 && p[4] <= 99);
        nationalities.add(p[2]);
      }
      if (quality.has(id)) assert.equal(players.reduce((sum, p) => sum + p[4], 0), players.length * quality.get(id)!, String(id));
    }
  }
  for (const code of nationalities) {
    if (code.length === 2) assert.equal(new Intl.Locale("en-" + code).region, code);
    else assert.ok(["ENG", "SCO", "WAL", "NIR", "BES"].includes(code));
  }
  const empty = career.leagues.filter(l => l.clubs.every(id => !seen.has(career.club.get(id)!.canonical ?? id)));
  assert.deepEqual(empty.map(l => l.code).sort(), ["J1", "MLS", "MX", "SPL"]);
  assert.ok(seen.has(256)); // Celtic, from rest_of_europe
  assert.equal(squadFile(493), undefined); // Shakhtar has no players
});

test("age and quality are derived from the snapshot without changing it, even at the rating limits", () => {
  const base: Player[] = [["A", 18, "ES", "GK", 50], ["B", 27, "BR", "CB", 64], ["C", 31, "ENG", "ST", 66]];
  for (const q of [1, 2, 59, 61, 98, 99]) {
    const squad = seasonSquad(base, 3, q);
    assert.deepEqual(squad.map(p => p[1]), [21, 30, 34]);
    assert.equal(squad.reduce((sum, p) => sum + p[4], 0), 3 * q);
    assert.ok(squad.every(p => p[4] >= 1 && p[4] <= 99));
  }
  assert.deepEqual(base[0], ["A", 18, "ES", "GK", 50]);
  assert.deepEqual(fitRatings([73.8, 70.4, 70.3], 70), [72, 69, 69]);
});

test("promoted Série C clubs retain their original identity and generated clubs never inherit a squad", () => {
  const team = { id: 5, origin: "real", country: "BRA", name: "Maranhão", shortName: "Maranhão", tla: "MAC", realId: 20043 } as const;
  assert.equal(worldSquadId(team), 9303);
  assert.equal(worldSquadId({ ...team, origin: "new" }), undefined);
  assert.equal(worldSquadId({ ...team, realId: 5, shortName: "Northbridge" }), undefined);
});

test("the review retains opening values and promoted squads follow their new division's quality", async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-06T12:00:00Z") });
  const pack = await worldStartPack().finally(() => mock.timers.reset());
  const world = createWorld(pack, { league: "BSC", club: 20043 }, 42);
  const review = playSeason(world);
  const next = startNextSeason(review);
  const promoted = world.divisions.find(d => d.code === "BSC")!.clubs
    .filter(id => next.divisions.find(d => d.code === "BSB")!.clubs.includes(id));
  assert.ok(promoted.length);
  for (const id of promoted) {
    const first = worldSquadSeason(world, id);
    assert.deepEqual(worldSquadSeason(review, id), first);
    const second = worldSquadSeason(next, id);
    assert.equal(second.seasons, 1);
    assert.equal(second.quality, Math.round(worldQuality("BSB", ...next.levels[id]!)));
    const club = worldSquadId(next.clubs[id]!)!;
    const squads: CountrySquads = JSON.parse(readFileSync("public" + squadFile(club), "utf8"));
    const players = seasonSquad(squads[club]!, second.seasons, second.quality);
    assert.equal(players[0]![1], squads[club]![0]![1] + 1);
    assert.equal(players.reduce((sum, p) => sum + p[4], 0), players.length * second.quality!);
  }
});
