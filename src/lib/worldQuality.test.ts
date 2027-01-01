import { forecast } from "./worldEvolution.ts";
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { clubLevel, clubQuality } from "../engine/clubQuality.ts";
import { hashSeed } from "../engine/rng.ts";
import { createWorld, playSeason, WORLD_COUNTRIES, WORLD_LEAGUES } from "./myWorld.ts";
import { worldStartPack } from "./myWorldStart.ts";
import { worldClubQualities } from "./worldQuality.ts";

test("Career seed and scale retain their original semantics", () => {
  assert.equal(hashSeed(42, "event", 1), 582584996);
  assert.equal(clubLevel(1, 1, 1), Math.log(0.85));
  assert.equal(clubQuality(0, 0, 0), 48);
  assert.equal(clubQuality(1, -1, 1), 88);
});

test("fixed scale respects strength, division and display limits", () => {
  const scores = worldClubQualities({
    divisions: [{ code: "PL", clubs: [1, 2, 3, 4, 5] }, { code: "ELC", clubs: [6] }],
    ratings: { 1: [1, 1], 2: [1.1, 1], 3: [1, 0.9], 4: [2.5, 0.4], 5: [0.05, 4], 6: [1, 1] },
  });
  assert.equal(Math.round(scores.get(1)!), 74);
  assert.ok(scores.get(2)! > scores.get(1)!);
  assert.ok(scores.get(3)! > scores.get(1)!);
  assert.equal(scores.get(4), 99);
  assert.equal(scores.get(5), 1);
  assert.ok(scores.get(6)! < scores.get(1)!);
});

test("all divisions have comparable quality without changing a seeded season", async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  // Match the generated divisions to the committed 2026 Série C season.
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-06T12:00:00Z") });
  const pack = await worldStartPack().finally(() => mock.timers.reset());
  const selection = { league: "PL", club: pack.leagues.find((l) => l.code === "PL")!.teams[0]!.id } as const;
  const england = createWorld(pack, selection, 42, new Date(0));
  const world = createWorld(pack, { ...selection, countries: WORLD_COUNTRIES }, 42, new Date(0));
  const baseline = playSeason(structuredClone(world));
  const scores = worldClubQualities(world);
  assert.equal(world.divisions.length, WORLD_LEAGUES.length);
  assert.equal(scores.size, world.divisions.flatMap((d) => d.clubs).length);
  for (const q of scores.values()) assert.ok(Number.isFinite(q));
  for (const [id, q] of worldClubQualities(england)) assert.equal(scores.get(id), q);
  assert.deepEqual(playSeason(world), baseline);
});

test("entry forecasts stay fixed when results change and surprise excludes inherited games", async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  const pack = await worldStartPack();
  const world = createWorld(pack, { league: "PL", club: pack.leagues.find(l => l.code === "PL")!.teams[0]!.id }, 42);
  const d = world.divisions[0]!;
  const homeId = d.clubs[0]!;
  const awayId = d.clubs[1]!;
  const fixtures = Array.from({ length: 10 }, (_, id) => ({
    id, homeId, awayId, matchday: id + 1, utcDate: "", result: id < 2 ? { home: 0, away: 1 } : null,
  }));
  const wins = Object.fromEntries(fixtures.map(f => [f.id, { home: 2, away: 0 }]));
  const losses = Object.fromEntries(fixtures.map(f => [f.id, { home: 0, away: 1 }]));
  const win = forecast(world, d, fixtures, wins).get(homeId)!;
  const loss = forecast(world, d, fixtures, losses).get(homeId)!;
  assert.equal(win.position, loss.position);
  assert.ok(win.surprise > 0 && loss.surprise < 0);
  assert.equal(forecast(world, d, fixtures.slice(0, 9), wins).get(homeId)!.surprise, 0);
  const deducted = forecast(world, { ...d, deductions: { [homeId]: 50 } }, fixtures, wins).get(homeId)!;
  assert.equal(deducted.surprise, win.surprise);
  assert.ok(deducted.position > win.position);
});

test("imported results and overrides move projections without rewriting the saved preseason", async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  const { preseason } = await import("./worldEvolution.ts");
  const { upgradeWorld } = await import("./myWorld.ts");
  const pack = await worldStartPack();
  const league = pack.leagues.find(l=>l.code==="PL")!;
  const team = league.teams[0]!;
  const w = createWorld({...pack,dataset:"frozen",seeds:{[team.id]:[52,2]}},{league:"PL",club:team.id},7);
  const d = w.divisions[0]!;
  const before = preseason(w,d);
  const homeId = w.userClub;
  const awayId = d.clubs.find(id=>id!==homeId)!;
  const schedule = Array.from({length:20},(_,id)=>({id,matchday:id+1,utcDate:"",homeId,awayId,result:null}));
  const scores = Object.fromEntries(schedule.map(f=>[f.id,{home:4,away:0}]));
  assert.equal(forecast(w,d,schedule,scores,true).get(homeId)!.position,1);
  assert.equal(before.get(homeId)!.position,d.clubs.length);
  const resumed=upgradeWorld(JSON.parse(JSON.stringify(w)),{...pack,seeds:{[team.id]:[90,0]},heritage:{[team.id]:99}});
  assert.deepEqual(preseason(resumed,resumed.divisions[0]!),before);
  const after=playSeason(resumed);
  const saved=after.history[0]!.divisions[0]!;
  assert.equal(saved.progress![saved.rows.findIndex(r=>r[0]===homeId)]![1],before.get(homeId)!.position);
  assert.equal(after.evolution!.preseason,undefined);
  delete resumed.evolution;
  const legacy=upgradeWorld(resumed);
  assert.equal(upgradeWorld(legacy),legacy);
  assert.deepEqual(legacy.levels,resumed.levels);
});
