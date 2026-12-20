import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { espnFacts, type Fact } from "../../scripts/seasons/importers.ts";
import { updateSeason } from "../../scripts/seasons/update.ts";
import { buildCup } from "../engine/cup.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode, LEAGUES } from "../config/leagues.ts";
import { cachedCupDraw, freshCupDraw, getCupData, getCupDraw } from "./cupData.ts";
import type { EspnEvent } from "./espn.ts";
import { getLeagueBase, getPastSeasonData } from "./leagueData.ts";
import { announceSeason, refreshLeagues } from "./refreshRun.ts";
import { cupLayouts, selectedSeasons } from "./seasonFiles.ts";
import { cupLayout } from "./seasonLayout.ts";
import { parseStoredCup } from "./storedCup.ts";
import { parseStoredSeason } from "./storedSeason.ts";

const now = Date.parse("2026-12-20T12:00Z");
const cup = (code: string) => CUPS.find(c => c.code === code)!;
function seed(code: string) {
  const read = (file: string) => JSON.parse(readFileSync("src/data/" + file + ".json", "utf8"));
  return {
    season: read("seasons/" + code + "/2026") as { fixtures: Fact[] },
    overrides: read("overrides/" + code) as { fixtures: Partial<Fact>[] },
  };
}

test("all reviewed draws, feeders, continental tables and knockout games work offline", async t => {
  const old = process.env;
  process.env = { ...old, FOOTSIMU_STORED_SEASONS: "all:2026", FOOTSIMU_SAMPLE_DATA: "0", FOOTSIMU_SEASON_URL: "off" };
  t.after(() => { process.env = old; });
  t.mock.timers.enable({ apis: ["Date"], now });
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  assert.equal(selectedSeasons("all:2026").length, 48);
  assert.deepEqual(selectedSeasons("FAC:2026,PL:2026"), ["FAC:2026", "PL:2026", "ELC:2026", "EL1:2026", "EL2:2026"]);
  assert.deepEqual(new Set(selectedSeasons("SUD:2026")), new Set(["SUD:2026", "LIB:2026", "BSA:2026", "BSB:2026"]));
  assert.ok(selectedSeasons("UCL:2026").includes("PL:2026"));
  let ties = 0, legs = 0, slots = 0, tables = 0, playoffs = 0;
  for (const c of CUPS) {
    const data = await getCupData(c);
    assert.equal(data.provider, "first-party");
    assert.equal(data.seasonKey, c.code + ":2026");
    assert.ok(Object.keys(data.strengths).length);
    assert.deepEqual((await getCupDraw(c)).real, data.real);
    assert.deepEqual((await freshCupDraw(c))?.real, data.real);
    ties += data.real.length;
    legs += data.real.flatMap(tie => tie.legs).length;
    slots += cupLayout(c, 2026).byId.size;
    const run = await refreshLeagues({ only: c.code, full: true }, { expire: assert.fail });
    assert.equal(run.cups.results[0]?.why, "own-data");
  }
  for (const league of LEAGUES.filter(l => l.continental)) {
    const data = await getLeagueBase(league);
    assert.equal(data.provider, "first-party");
    assert.deepEqual(await getPastSeasonData(league, 2026), data);
    tables += data.fixtures.length;
    playoffs += data.postseason?.length ?? 0;
    const run = await refreshLeagues({ only: league.code, full: true }, { expire: assert.fail });
    assert.equal(run.continental.results[0]?.why, "own-data");
  }
  // A qualifier can finish between publications without adding a slot.
  const pending = seed("CDF").season.fixtures.find(f => f.id === 401937580)!.score ? 0 : 1;
  assert.deepEqual([ties, legs, slots - legs, tables, playoffs], [775 - pending, 817 - pending, 8 + pending, 588, 74]);
  assert.equal(network.mock.callCount(), 0);
});

test("Coupe de France adds 16 reviewed games and waits for the right host of Auxerre", async () => {
  const c = cup("CDF");
  const pair = seed(c.code);
  const { meta, byId } = cupLayout(c, 2026);
  const ids = new Set(meta.reviewedAdditions);
  assert.equal(ids.size, 16);
  assert.equal(byId.get(401947454)?.awayId, 172);
  assert.deepEqual(ids, new Set(meta.rounds.roundOf32!.map(row => row[0])));
  const prior = structuredClone(pair);
  prior.season.fixtures = prior.season.fixtures.filter(f => !ids.has(f.id));
  const publish = (previous: string) => updateSeason(c, 2026, pair, previous,
    [{ name: "test", fetch: async () => pair.season.fixtures }], now, assert.fail);
  const added = await publish(JSON.stringify(prior));
  assert.equal(added.scope, "correction");
  assert.deepEqual(JSON.parse(added.text), pair);
  assert.equal((await publish(added.text)).changed, false);

  const draw = (patch: Partial<Fact>) => parseStoredCup(c, 2026, pair.season, {
    ...pair.overrides, fixtures: [{ id: 401937580, ...patch }],
  }).real.filter(t => t.round === "roundOf32");
  const pending = draw({ status: "live" });
  assert.equal(pending.length, 15);
  assert.ok(pending.some(t => t.homeId === 3171 && t.awayId === 2697)); // Clermont v Le Mans
  assert.ok(pending.some(t => t.homeId === 7718 && t.awayId === 160)); // Concarneau v PSG
  assert.ok(!pending.some(t => t.awayId === 172));
  for (const [host, patch] of [
    [175, { score: { home: 2, away: 0 } }],
    [134129, { score: { home: 1, away: 1 }, penalties: { home: 3, away: 4 } }],
  ] as const) {
    const ties = draw({ status: "finished", ...patch });
    assert.equal(ties.length, 16);
    assert.equal(new Set(ties.flatMap(t => [t.homeId, t.awayId])).size, 32);
    assert.deepEqual(new Set(ties.map(t => t.legs[0]!.id)), ids);
    assert.equal(ties.find(t => t.awayId === 172)?.homeId, host);
    const round = buildCup(c, ties, {}, { entrants: {}, drawSalt: 1, roundDates: meta.roundDates })
      .find(r => r.config.key === "roundOf32")!;
    assert.equal(round.drawn, "real");
  }
});

test("a named cup host must match the reviewed qualifier even when events arrive out of order", () => {
  const c = cup("CDF");
  const event = (id: number, home: number, away: number, played = false): EspnEvent => ({
    id: String(id), season: { year: 2026 }, date: "2027-01-09T20:00Z",
    status: { type: { name: played ? "STATUS_FINAL" : "STATUS_SCHEDULED", state: played ? "post" : "pre", completed: played } },
    competitions: [{ competitors: [
      { homeAway: "home", team: { id: String(home), displayName: home ? "Host" : "TBD Home" }, score: "6" },
      { homeAway: "away", team: { id: String(away), displayName: "Guest" }, score: "1" },
    ] }],
  });
  const qualifier = event(401937571, 3171, 11884, true);
  assert.equal(espnFacts(c, 2026, [event(401947460, 3171, 2697), qualifier]).length, 2);
  assert.throws(() => espnFacts(c, 2026, [event(401947460, 11884, 2697), qualifier]), /host/);
  assert.throws(() => espnFacts(c, 2026, [event(401947460, 0, 2697, true), qualifier]), /host/);
});

test("a conflicting qualifier cannot give Clermont a result played by Red Star", async () => {
  const pair = seed("CDF");
  const feed = structuredClone(pair.season.fixtures);
  Object.assign(feed.find(f => f.id === 401937571)!, { score: { home: 0, away: 1 } });
  Object.assign(feed.find(f => f.id === 401947460)!, { status: "finished", score: { home: 3, away: 1 } });
  const notes: string[] = [];
  const result = await updateSeason(cup("CDF"), 2026, pair, JSON.stringify(pair),
    [{ name: "test", fetch: async () => feed }], now, note => notes.push(note));
  assert.equal(result.failed, true);
  assert.equal(result.changed, false);
  assert.ok(notes.some(note => note.includes("Conflicting host for 401947460")));
});

test("knockout-only Sudamericana entrants do not occupy group places or accept deductions", () => {
  const { season, overrides } = seed("SUD");
  const league = getLeagueByCode("SUD")!;
  const { data } = parseStoredSeason(league, 2026, season, overrides);
  const grouped = new Set(data.groups!.flatMap(g => g.teamIds));
  assert.equal(grouped.size, 32);
  const entrants = data.teams.filter(t => !grouped.has(t.id));
  assert.equal(entrants.length, 8);
  assert.throws(() => parseStoredSeason(league, 2026, season, {
    ...overrides, deductions: { [entrants[0]!.id]: 1 },
  }), /deduction/);
});

test("two-leg draws, penalties and corrections keep their original fixture identities", () => {
  const { season, overrides } = seed("CDB");
  const original = parseStoredCup(cup("CDB"), 2026, season, overrides);
  assert.ok(original.real.some(t => t.legs.length === 2));
  const leg = original.real.flatMap(t => t.legs).find(l => l.penalties)!;
  const moved = parseStoredCup(cup("CDB"), 2026, season, {
    ...overrides, fixtures: [{ id: leg.id, status: "postponed", utcDate: "2026-12-25T15:00Z", venue: "New ground" }],
  });
  const game = moved.real.flatMap(t => t.legs).find(l => l.id === leg.id)!;
  assert.deepEqual({ ...game, penalties: undefined }, { ...leg, result: null, penalties: undefined, utcDate: "2026-12-25T15:00Z" });
  assert.equal(game.penalties, undefined);
  assert.equal(moved.venues?.[leg.id], "New ground");
  assert.throws(() => parseStoredCup(cup("CDB"), 2026, season, { ...overrides, deductions: { 1: 1 } }), /deductions/);
});

test("new draws require review and unresolved opponents never produce scored ties", () => {
  const c = cup("CIT");
  const { season, overrides } = seed(c.code);
  const open = [...cupLayout(c, 2026).byId.values()].find(s => !s.homeId || !s.awayId)!;
  const event: EspnEvent = {
    id: String(open.id), date: "2027-02-03T20:00Z", season: { year: 2026 },
    status: { type: { name: "STATUS_FINAL", state: "post", completed: true } },
    competitions: [{ competitors: [
      { homeAway: "home", team: { id: String(open.homeId || 1), displayName: "Home" }, score: "2" },
      { homeAway: "away", team: { id: String(open.awayId || 2), displayName: "Away" }, score: "1" },
    ] }],
  };
  const notes: string[] = [];
  const facts = espnFacts(c, 2026, [event, { ...event, id: "999999999" }], note => notes.push(note));
  assert.deepEqual(facts, [{ id: open.id, utcDate: event.date, status: "scheduled" }]);
  assert.equal(notes.length, 2);
  assert.throws(() => parseStoredCup(c, 2026, season, {
    ...overrides, fixtures: [{ id: open.id, status: "finished", score: { home: 2, away: 1 } }],
  }), /unresolved/);
  const known = [...cupLayout(c, 2026).byId.values()].find(s => s.homeId && s.awayId)!;
  assert.throws(() => espnFacts(c, 2026, [{ ...event, id: String(known.id) }], assert.fail), /participants/);
});

test("only reviewed additions extend a published draw and prior scores survive subsequent imports", async t => {
  const c = cup("FAC");
  const pair = seed(c.code);
  const previous = structuredClone(pair);
  const added = previous.season.fixtures.pop()!;
  const finished = previous.season.fixtures.find(f => f.score)!;
  finished.score = { home: 8, away: 0 };
  const publish = (text: string) => updateSeason(c, 2026, pair, text,
    [{ name: "test", fetch: async () => pair.season.fixtures }], now, () => {});
  const text = JSON.stringify(previous);
  await assert.rejects(publish(text), /incomplete schedule/);
  const layout = cupLayouts["FAC:2026"]!;
  layout.reviewedAdditions = [added.id];
  t.after(() => { delete layout.reviewedAdditions; });
  const first = await publish(text);
  assert.equal(first.scope, "correction");
  const saved = JSON.parse(first.text) as typeof pair;
  assert.deepEqual(saved.season.fixtures.find(f => f.id === finished.id), finished);
  assert.deepEqual(saved.season.fixtures.find(f => f.id === added.id), added);
  assert.equal((await publish(first.text)).changed, false);
});

test("only validated cup and continental publications expire their own tags", async () => {
  const env = { FOOTSIMU_STORED_SEASONS: "all:2026", FOOTSIMU_SEASON_URL: "data" };
  for (const code of ["FAC", "UCL"]) {
    const text = JSON.stringify(seed(code));
    const digest = createHash("sha256").update(text).digest("hex");
    const tags: string[] = [];
    const notice = "season:" + code + ":2026:" + digest + ":update";
    const announce = (body: string) => announceSeason(notice, {
      env, expire: tag => tags.push(tag), fetcher: async () => new Response(body),
    });
    assert.equal((await announce(text + " ")).state, "pending");
    assert.deepEqual(tags, []);
    assert.equal((await announce(text)).state, "published");
    assert.deepEqual(tags, code === "FAC" ? ["cup:FAC"] : ["league:UCL", "league:UCL-outlook"]);
  }
});

test("a missing stored cup never falls back to a provider or sample", async t => {
  const old = process.env;
  process.env = { ...old, FOOTSIMU_STORED_SEASONS: "FAC:2026", FOOTSIMU_SAMPLE_DATA: "0", FOOTSIMU_SEASON_URL: "data" };
  t.after(() => { process.env = old; });
  t.mock.timers.enable({ apis: ["Date"], now });
  const network = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  assert.equal(await cachedCupDraw(cup("FAC")), undefined);
  assert.equal(network.mock.callCount(), 0);
  await assert.rejects(getCupData(cup("FAC")), /missing data branch publication/);
  assert.equal(network.mock.callCount(), 1);
});
