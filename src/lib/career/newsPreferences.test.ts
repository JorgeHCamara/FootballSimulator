import assert from "node:assert/strict";
import { test } from "node:test";
import { continentOf } from "../../config/continents.ts";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { choose, newCareer } from "./game.ts";
import { defaultNewsCountries, needsNewsPicker, newsClubCountry, type NewsCountries } from "./newsPreferences.ts";
import { loadCareer, saveCareer } from "./save.ts";
import { reconcile } from "./storage.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const academy = newCareer(data, { name: "Test", number: 9, foot: "right", position: "ST", country: "Nigeria", speed: "intense", seed: 42 });
const first = choose(data, academy, 0);

test("the agent first asks after a senior season and defaults to the club's continent", () => {
  assert.equal(needsNewsPicker(data, academy), false);
  assert.equal(needsNewsPicker(data, first), true);
  const country = newsClubCountry(data, first);
  assert.equal(country, "England");
  assert.equal(newsClubCountry(data, { ...first, club: null, league: null }), country);
  const defaults = defaultNewsCountries(data, country);
  assert.ok(defaults.includes(country));
  assert.ok(defaults.includes("Spain"));
  assert.ok(defaults.every(name => continentOf(name) === "Europe"));
});

test("Career saves custom news countries and all countries, and older saves can still opt in", t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true, value: { setItem: store.set.bind(store), getItem: store.get.bind(store) },
  });
  assert.ok(saveCareer(first));
  assert.ok(needsNewsPicker(data, reconcile(data, loadCareer()!)));
  const choices: NewsCountries[] = [["Brazil", "Japan"], "all"];
  for (const countries of choices) {
    const news = { clubCountry: "England", countries };
    assert.ok(saveCareer({ ...first, news }));
    const resumed = reconcile(data, loadCareer()!);
    assert.deepEqual(resumed.news, news);
    assert.equal(needsNewsPicker(data, resumed), false);
  }
});

test("domestic moves keep the choice, international loans and returns prompt again", () => {
  const news = { clubCountry: "England", countries: ["England"] };
  const domestic = data.league.get("PL")!.clubs.find(id => id !== first.club)!;
  const moved = choose(data, { ...first, news, decision: { kind: "transfer", options: [{ kind: "club", club: domestic }] } }, 0);
  assert.deepEqual(moved.news, news);
  assert.equal(needsNewsPicker(data, moved), false);
  const abroad = data.league.get("BSA")!.clubs[0]!;
  const loan = choose(data, { ...moved, decision: { kind: "loan", options: [{ kind: "club", club: abroad, loan: true }] } }, 0);
  assert.equal(newsClubCountry(data, loan), "Brazil");
  assert.ok(needsNewsPicker(data, loan));
  const updated = { ...loan, news: { clubCountry: "Brazil", countries: "all" as const } };
  assert.equal(needsNewsPicker(data, updated), false);
  const back = choose(data, { ...updated, decision: { kind: "return", options: [{ kind: "stay" }] } }, 0);
  assert.equal(newsClubCountry(data, back), "England");
  assert.ok(needsNewsPicker(data, back));
});
