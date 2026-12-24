import assert from "node:assert/strict";
import { it } from "node:test";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { careerDataForSave, seasonExpectations } from "./evolution.ts";
import { choose, newCareer, seasons, type CareerState, type SeasonRecord } from "./game.ts";
import { careerLegacy, legacyTier, legacyWeights } from "./legacy.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const sport = 7635, flamengo = 819;
function player(country = "Brazil") {
  return newCareer(data, { seed: 17, country, name: "Jorginho", number: 11, foot: "right", position: "CAM", speed: "intense" });
}

function year(state: CareerState, overrides: Partial<SeasonRecord> = {}) {
  const s: SeasonRecord = {
    age: state.age++, club: sport, league: "BSA", ovr: 77, minutes: 0.8, apps: 32, goals: 8, assists: 13,
    cleanSheets: 0, performance: 0.6, title: false, expectedPlace: 17, place: 12, promoted: false,
    relegated: false, loan: false, captain: false, value: 2500000,
    table: Array.from({ length: 20 }, (_, i) => [i + 1, 38, 12, 14, 12, 47, 47]), ...overrides,
  };
  const { club, league, loan } = s;
  state.blocks.push({ club, league, q: data.club.get(club)!.q, loan, seasons: [s] });
  return s;
}

it("freezes the opening forecast and handles old seasons without changing the save", () => {
  const start = player();
  const forecast = seasonExpectations(careerDataForSave(data, start), new Map());
  const state = choose(data, start, 0);
  const first = seasons(state)[0]!;
  assert.equal(first.expectedPlace, forecast.get(first.club)!.position);
  assert.ok(first.expectedPlace);
  const old = player();
  year(old, { expectedPlace: undefined, place: 16 });
  year(old, { expectedPlace: undefined, place: 2 });
  const copy = structuredClone(old);
  const result = careerLegacy(data, old);
  assert.deepEqual(old, copy);
  assert.deepEqual(careerLegacy(data, copy), result);
  assert.ok(result.points.expectations > 0);
  seasons(old)[1]!.league = "BSB";
  assert.equal(careerLegacy(data, old).points.expectations, 0);
  seasons(old)[1]!.league = "BSA";
  seasons(old)[1]!.club = flamengo;
  assert.equal(careerLegacy(data, old).points.expectations, 0);
});

it("recognises 14 trophyless seasons helping Sport survive even after leaving", () => {
  const state = player();
  for (const place of [16, 12, 8, 15, 14, 10, 7, 16, 10, 13, 11, 16, 12, 15]) year(state, { place });
  assert.ok(careerLegacy(data, state).badges.includes("oneClub"));
  year(state, { club: flamengo, expectedPlace: 1 });
  const { points, badges, legendClub, loyalClub } = careerLegacy(data, state);
  assert.equal(points.club, 0);
  assert.equal(points.awards, 0);
  assert.equal(points.loyalty, 5);
  assert.equal(points.expectations, 10);
  assert.equal(legendClub, sport);
  assert.equal(loyalClub, sport);
  for (const badge of ["legend", "servant", "saviour"]) assert.ok(badges.includes(badge));
  assert.ok(!badges.includes("oneClub"));
  assert.equal(new Set(badges).size, badges.length);
});

it("rewards the underdog title more and excludes a passenger's medals", () => {
  const surprise = player(), favourite = player(), bench = player();
  for (let i = 0; i < 3; i++) {
    year(surprise, { title: true, place: 1 });
    year(favourite, { club: flamengo, expectedPlace: 1, title: true, place: 1 });
    year(bench, { title: true, place: 1, minutes: 0, apps: 0, goals: 0, assists: 0 });
  }
  const a = careerLegacy(data, surprise), b = careerLegacy(data, favourite), c = careerLegacy(data, bench);
  assert.ok(a.points.club > b.points.club && a.points.expectations > b.points.expectations);
  assert.equal(c.points.club + c.points.expectations + c.points.performance, 0);
  assert.deepEqual(c.badges, []);
});

it("values World Cup progress, the odds faced by Canada and actual tournament appearances", () => {
  function run(country: string, won: boolean, played: boolean) {
    const state = player(country);
    const stats = { apps: played ? 8 : 0, goals: played ? 4 : 0, assists: played ? 3 : 0, cleanSheets: 0 };
    const games = [0, 0, 0, 32, 16, 8, 4, 2].map(round => ({ round, opponent: "DE", gf: 2, ga: 1 }));
    year(state, { international: stats, tournament: { ...stats, cup: "world", year: 2026, games, won, winner: won ? country : "DE" } });
    return careerLegacy(data, state);
  }
  const canada = run("Canada", true, true), brazil = run("Brazil", true, true);
  assert.ok(canada.points.international > brazil.points.international);
  assert.ok(brazil.points.international > run("Brazil", false, true).points.international);
  assert.ok(canada.badges.includes("hero"));
  const unused = run("Canada", true, false);
  assert.equal(unused.points.international, 0);
  assert.ok(!unused.badges.includes("hero"));
});

it("rates keepers by clean sheets, with no top-scorer requirement", () => {
  const keeper = player();
  keeper.setup.position = "GK";
  for (let i = 0; i < 10; i++) year(keeper, { goals: 0, assists: 0, cleanSheets: 17, performance: undefined });
  const strong = careerLegacy(data, keeper);
  assert.ok(strong.badges.includes("wall"));
  for (const s of seasons(keeper)) s.cleanSheets = 3;
  const weak = careerLegacy(data, keeper);
  assert.ok(!weak.badges.includes("wall"));
  assert.ok(strong.points.performance > weak.points.performance);
});

it("distinguishes late breakthroughs, recoveries, promotions and international moves", () => {
  const state = player();
  state.age = 24;
  const leagues = ["BSB", "ELC", "BL1", "PD", "SA"];
  for (const [i, ovr] of [80, 74, 76, 81, 86].entries()) {
    const league = leagues[i]!;
    year(state, { league, club: data.league.get(league)!.clubs[0]!, ovr, promoted: i < 2 });
  }
  const { badges } = careerLegacy(data, state);
  for (const badge of ["late", "comeback", "promotion", "globetrotter"]) assert.ok(badges.includes(badge));
  assert.ok(!badges.includes("wonderkid"));
});

it("adds up all eight categories and keeps the highest tiers rare but attainable", () => {
  const state = player();
  for (let i = 0; i < 20; i++) {
    const international = { apps: 10, goals: 5, assists: 4, cleanSheets: 0 };
    year(state, { league: "PL", ovr: 97, title: true, place: 1, expectedPlace: 2, goals: 22, assists: 18,
      international, awards: i < 4 ? [{ kind: "ballon" }] : [],
      tournament: i % 4 ? undefined : { cup: "world", won: true, winner: "BR", year: 2026 + i,
        ...international, apps: 8, games: [0, 0, 0, 32, 16, 8, 4, 2].map(round => ({ round, opponent: "DE", gf: 2, ga: 1 })) },
    });
    const { points, score } = careerLegacy(data, state);
    assert.equal(score, Object.values(points).reduce((a, b) => a + b, 0));
    assert.ok(score <= 100);
    if (!i) assert.ok(score < 50);
  }
  const { score, tier, badges, points } = careerLegacy(data, state);
  assert.deepEqual(points, legacyWeights);
  assert.equal(score, 100);
  assert.equal(tier, "greatest");
  for (const badge of ["oneClub", "wonderkid", "superstar", "winner"]) assert.ok(badges.includes(badge));
  assert.deepEqual([0, 19, 20, 35, 50, 65, 75, 85, 93, 97, 98].map(legacyTier),
    ["unfulfilled", "unfulfilled", "modest", "professional", "successful", "distinguished", "exceptional", "worldClass", "legend", "legend", "greatest"]);
});
