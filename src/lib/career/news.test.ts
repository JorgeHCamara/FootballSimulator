import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCareerData } from "./buildData.ts";
import { LAST_AGE } from "./constants.ts";
import { parseCareerData } from "./data.ts";
import { choose, newCareer, seasons } from "./game.ts";
import { careerNews } from "./news.ts";

const data = parseCareerData(buildCareerData(), "test");
const first = choose(data, newCareer(data, {
  name: "Test", number: 9, foot: "right", position: "ST", country: "England", speed: "intense", seed: 42,
}), 0);
const mine = seasons(first)[0]!.club;
const local = data.league.get("PL")!.clubs.find(id => id !== mine)!;
const [brazil, other] = data.league.get("BSA")!.clubs;

test("skip the news popup without a journal, without stories or when every story is filtered out", () => {
  const state = structuredClone(first);
  delete state.evolution!.events;
  assert.deepEqual(careerNews(data, state, "all"), []);
  state.evolution!.events = { version: 1, starts: [] };
  assert.deepEqual(careerNews(data, state, "all"), []);
  state.evolution!.events.starts.push([mine, 2, "project"], [99999999, 2, "crisis"]);
  state.evolution!.events.breakthroughs = [[local, 1]];
  assert.deepEqual(careerNews(data, state, ["Brazil"]), []);
});

test("the player's own story leads even when a new local project outranks a breakthrough", () => {
  const state = structuredClone(first);
  state.evolution!.events = {
    version: 1,
    starts: [[brazil!, 2, "investment", 1], [local, 2, "takeover"]],
    breakthroughs: [[other!, 1], [mine, 1]],
  };
  const stories = careerNews(data, state, "all");
  assert.deepEqual(stories.map(s => s.club), [mine, local, brazil, other]);
  assert.deepEqual(stories[0], { club: mine, mine: true, country: "England", type: "breakthrough" });
  assert.deepEqual(stories[2], {
    club: brazil, mine: false, country: "Brazil", type: "start", kind: "investment", revival: true, year: 1, total: 3,
  });
  assert.deepEqual(careerNews(data, state, ["Brazil"]), stories.slice(2));
});

test("follow-ups cover milestones and final years without repeating old breakthroughs", () => {
  const state = choose(data, first, 0);
  const second = seasons(state)[1]!;
  const table = second.leagues!.BSA!.table;
  const [champion, quiet, ending] = [table[0]![0], table[5]![0], table[6]![0]];
  state.evolution!.events = {
    version: 1,
    starts: [[champion, 2, "project"], [quiet, 2, "takeover"], [ending, 2, "recruitment"]],
    breakthroughs: [[quiet, 1]],
  };
  const stories = careerNews(data, state, ["Brazil"]);
  assert.equal(stories.length, 2);
  assert.deepEqual(stories.find(s => s.club === champion), {
    club: champion, mine: false, country: "Brazil", type: "followup", kind: "project",
    revival: false, year: 2, total: 3, reason: "podium",
  });
  assert.ok(stories.some(s => s.club === ending && s.type === "followup" && s.reason === "last"));
  second.age = LAST_AGE;
  assert.deepEqual(careerNews(data, state, "all"), []);
});
