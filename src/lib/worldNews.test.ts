import assert from "node:assert/strict";
import { before, test } from "node:test";
import type { ClubEvents } from "../engine/clubEvents.ts";
import { createWorld, playSeason, WORLD_SEASONS, type World } from "./myWorld.ts";
import { worldStartPack } from "./myWorldStart.ts";
import { worldNews } from "./worldNews.ts";

let saved: World;
before(async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  const pack = await worldStartPack();
  const club = pack.leagues.find(l => l.code === "PL")!.teams[0]!.id;
  saved = playSeason(createWorld(pack, { league: "PL", club, countries: ["ENG", "ESP"] }, 42));
});

function withEvents(events: ClubEvents, count = 1): World {
  const record = saved.history[0]!;
  const history = Array.from({ length: count }, (_, i) => ({ ...record, year: record.year + i }));
  return { ...saved, history, evolution: { ...saved.evolution!, events } };
}

test("all stories are visible by default, with the player's club and country first", () => {
  const mine = saved.userClub;
  const [local, other] = saved.divisions.find(d => d.code === "PL")!.clubs.filter(id => id !== mine);
  const [away, rival] = saved.divisions.find(d => d.code === "PD")!.clubs;
  const world = withEvents({
    version: 1, starts: [[away!, 2, "investment", 1], [local!, 2, "takeover"]],
    breakthroughs: [[mine, 1], [other!, 1], [rival!, 1], [mine, 2]],
  });
  const all = worldNews(world, 0);
  assert.deepEqual(all.map(s => s.club), [mine, local, other, away, rival]);
  assert.deepEqual(all[0], { club: mine, country: "ENG", mine: true, type: "breakthrough" });
  assert.deepEqual(all[3], {
    club: away, country: "ESP", mine: false, type: "start", kind: "investment", revival: true, year: 1, total: 3,
  });
  assert.deepEqual(worldNews({ ...world, newsCountries: ["ESP"] }, 0), all.slice(3));
  assert.deepEqual(worldNews({ ...world, newsCountries: [] }, 0), []);
  assert.deepEqual(worldNews({ ...world, evolution: undefined }, 0), []);
  assert.deepEqual(worldNews(world, -1), []);
});

test("archived stories follow the saved season's promotions, relegations and podiums", () => {
  const divisions = saved.history[0]!.divisions;
  const top = divisions.find(d => d.code === "PL")!.rows;
  const promoted = divisions.find(d => d.code === "ELC")!.rows[0]![0];
  const relegated = top.at(-1)![0];
  const podium = top[0]![0];
  const [mine, quiet, ending] = top.slice(5, 8).map(row => row[0]);
  const world = withEvents({
    version: 1, starts: [
      [promoted, 2, "project"], [relegated, 2, "project"], [podium, 2, "project"],
      [mine!, 2, "project"], [quiet!, 2, "project"], [ending!, 2, "recruitment"],
    ],
  }, 4);
  world.userClub = mine!;
  assert.equal(worldNews(world, 0).length, 6);
  const updates = worldNews(world, 1);
  const reasons = new Map(updates.map(s => [s.club, s.type === "followup" && s.reason]));
  assert.equal(updates[0]!.club, mine);
  assert.equal(reasons.get(mine!), "ongoing");
  assert.equal(reasons.get(promoted), "promoted");
  assert.equal(reasons.get(relegated), "relegated");
  assert.equal(reasons.get(podium), "podium");
  assert.equal(reasons.get(ending!), "last");
  assert.ok(!reasons.has(quiet!));
  assert.deepEqual(worldNews(world, 3), []);
});

test("a completed world retains its archive and only reports actual wins at the final boundary", () => {
  const club = saved.userClub;
  const world = withEvents({
    version: 1, starts: [[club, WORLD_SEASONS, "generation"]], breakthroughs: [[club, WORLD_SEASONS]],
  }, WORLD_SEASONS);
  assert.equal(worldNews(world, WORLD_SEASONS - 2)[0]!.type, "start");
  assert.deepEqual(worldNews(world, WORLD_SEASONS - 1).map(s => s.type), ["breakthrough"]);
});
