import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import index from "../data/squadIndex.json" with { type: "json" };
import { clubById } from "./clubRegistry.ts";
import { squadFile } from "./squadFiles.ts";
import { positions, seasonSquad, type CountrySquads, type Player } from "./squads.ts";
import { worldSquadId, worldSquadSeason } from "./worldSquad.ts";
import { createWorld, playSeason, startNextSeason } from "./myWorld.ts";
import { worldStartPack } from "./myWorldStart.ts";
import { worldQuality } from "./worldQuality.ts";

test("country files have unique registry keys, slim rows and the exported OVRs", () => {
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
    }
  }
  for (const code of nationalities) {
    if (code.length === 2) assert.equal(new Intl.Locale("en-" + code).region, code);
    else assert.ok(["ENG", "SCO", "WAL", "NIR", "BES"].includes(code));
  }
  const squad = (id: number): Player[] => JSON.parse(readFileSync("public" + squadFile(id), "utf8"))[id];
  assert.equal(squad(359).find(p => p[0] === "David Raya")?.[4], 90);
  assert.equal(squad(83).find(p => p[0] === "Joan García")?.[4], 91);
  assert.equal(squad(900000010).length, 28); // Independente-PR → São Joseense
  assert.equal(squad(900000023).length, 24); // ABECAT → Agro
  assert.equal(clubById(19962)?.name, "Castanhal");
  assert.equal(squad(19962).length, 23);
  assert.ok(seen.has(256)); // Celtic, from rest_of_europe
  assert.equal(squadFile(493), undefined); // Shakhtar has no players
});

test("quality changes shift every exported OVR equally without redistributing points at the limits", () => {
  const base: Player[] = [["A", 18, "ES", "GK", 50], ["B", 27, "BR", "CB", 64], ["C", 31, "ENG", "ST", 91]];
  assert.deepEqual(seasonSquad(base, 0), base);
  assert.deepEqual(seasonSquad(base, 3, 2).map(p => [p[1], p[4]]), [[21, 52], [30, 66], [34, 93]]);
  assert.deepEqual(seasonSquad(base, 1, -4).map(p => p[4]), [46, 60, 87]);
  assert.deepEqual(seasonSquad(base, 1, 10).map(p => p[4]), [60, 74, 99]);
  assert.deepEqual(seasonSquad(base, 1, -50).map(p => p[4]), [1, 14, 41]);
  assert.deepEqual(base[0], ["A", 18, "ES", "GK", 50]);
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
  const followingReview = playSeason(next);
  const following = startNextSeason(followingReview);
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
    assert.equal(first.qualityChange, 0);
    assert.equal(second.qualityChange, second.quality! - first.quality!);
    assert.deepEqual(worldSquadSeason(followingReview, id), second);
    const third = worldSquadSeason(following, id);
    assert.equal(third.qualityChange, third.quality! - first.quality!);
    const players = seasonSquad(squads[club]!, second.seasons, second.qualityChange);
    assert.equal(players[0]![1], squads[club]![0]![1] + 1);
    for (const [i, p] of players.entries()) assert.equal(p[4] - squads[club]![i]![4], second.qualityChange);
  }
});
