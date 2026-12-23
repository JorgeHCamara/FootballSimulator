import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CUPS } from "../../src/config/cups.ts";
import { getLeagueByCode } from "../../src/config/leagues.ts";
import { computeStandings } from "../../src/engine/standings.ts";
import { parseStoredSeason } from "../../src/lib/storedSeason.ts";
import type { EspnEvent } from "../../src/lib/espn.ts";
import { cupLayout } from "../../src/lib/seasonLayout.ts";
import { parseStoredCup } from "../../src/lib/storedCup.ts";
import { espnFacts, type Fact } from "./importers.ts";
import { updateSeason } from "./update.ts";

function event(id: number, home: number, away: number, slug: string, utcDate: string,
  score?: Fact["score"], pens?: Fact["penalties"]): EspnEvent {
  return {
    id: String(id), date: utcDate, season: { year: 2026, slug },
    status: { type: { name: score ? "STATUS_FINAL" : "STATUS_SCHEDULED", state: score ? "post" : "pre", completed: !!score } },
    competitions: [{ competitors: (["home", "away"] as const).map(side => ({
      homeAway: side, score: score && String(score[side]), shootoutScore: pens?.[side],
      team: { id: String(side === "home" ? home : away), displayName: side },
    })) }],
  };
}

// Retain all real IDs and historical results, then play the last known round
// and deliver a later draw in the same feed, in reverse chronological order.
function scenario(code: string) {
  const cup = CUPS.find(c => c.code === code)!;
  const season = JSON.parse(readFileSync("src/data/seasons/" + code + "/2026.json", "utf8"));
  const overrides = { version: 1, code, year: 2026, deductions: {}, fixtures: [] as Partial<Fact>[] };
  const { real } = parseStoredCup(cup, 2026, season, overrides);
  const last = real.at(-1)!.round;
  const games = real.flatMap(t => t.legs.map(g => event(g.id, g.homeId, g.awayId,
    cup.rounds.find(r => r.key === t.round)!.espnSlug, g.utcDate,
    t.round === last ? { home: 1, away: 0 } : g.result ?? undefined, g.penalties)));
  const winners = real.filter(t => t.round === last).map(t => t.homeId);
  const notes: string[] = [];
  const run = (extra: EspnEvent[], prior?: string) => updateSeason(cup, 2026, { season, overrides }, prior, [{
    name: "recorded ESPN",
    fetch: async (c, y, report, context, keep) => espnFacts(c, y, [...extra, ...games], report, context, keep),
  }], Date.now(), note => notes.push(note));
  return { cup, games, winners, notes, run, overrides };
}

test("Les Ulis retains the home slot at the Moustoir, including goals and shootouts in either feed order", () => {
  const { cup } = scenario("CDF");
  const id = 401947474;
  const time = "2027-01-10T14:00Z";
  const tie = (home: number, away: number, score?: Fact["score"], pens?: Fact["penalties"]) =>
    event(id, home, away, "round-of-32", time, score, pens);
  const read = (game: EspnEvent) => espnFacts(cup, 2026, [game])[0]!;
  assert.deepEqual(read(tie(273, 134085)), { id, utcDate: time, status: "scheduled" });
  assert.deepEqual(read(tie(273, 134085, { home: 3, away: 1 })).score, { home: 1, away: 3 });
  assert.deepEqual(read(tie(134085, 273, { home: 3, away: 1 })).score, { home: 3, away: 1 });
  assert.deepEqual(read(tie(273, 134085, { home: 1, away: 1 }, { home: 5, away: 4 })).penalties, { home: 4, away: 5 });
  assert.throws(() => read(tie(273, 175)), /participants/);
  assert.throws(() => read(event(401947455, 18066, 17621, "round-of-32", time)), /participants/);
  const season = JSON.parse(readFileSync("src/data/seasons/CDF/2026.json", "utf8"));
  const overrides = JSON.parse(readFileSync("src/data/overrides/CDF.json", "utf8"));
  const draw = parseStoredCup(cup, 2026, season, overrides);
  assert.equal(draw.venues?.[id], "Stade du Moustoir");
  assert.equal(draw.real.find(t => t.legs[0]!.id === id)?.homeId, 134085);
});

test("a bad participant or kickoff keeps its published row while unrelated fixtures update", async () => {
  const { games, run, notes } = scenario("CDF");
  const target = games.findIndex(g => g.id === "401947474");
  const original = games[target]!;
  const time = "2027-01-10T14:00Z";
  games[target] = event(401947474, 273, 134085, "round-of-32", time);
  const prior = (await run([])).text;
  games[target] = event(401947474, 273, 175, "round-of-32", time, { home: 9, away: 1 });
  const other = games.find(g => g.id === "401947455")!;
  delete other.competitions[0]!.competitors[0]!.score;
  const valid = games.find(g => g.id === "401947473")!;
  valid.status.type = { name: "STATUS_SCHEDULED", state: "pre", completed: false };
  // Start with the last two matches still pending.
  const saved = JSON.parse(prior);
  const row = (text: string, id: string) => JSON.parse(text).season.fixtures.find((f: Fact) => String(f.id) === id);
  for (const f of saved.season.fixtures) if ([other.id, valid.id].includes(String(f.id))) {
    f.status = "scheduled";
    delete f.score;
  }
  const before = JSON.stringify(saved);
  valid.date = "2027-01-09T14:00Z";
  await assert.rejects(run([]), /No validated feed/);
  const result = await run([], before);
  assert.ok(result.failed && result.changed);
  assert.equal(result.scope, "update");
  assert.deepEqual(row(result.text, original.id), row(before, original.id));
  assert.deepEqual(row(result.text, other.id), row(before, other.id));
  assert.equal(row(result.text, valid.id).utcDate, valid.date);
  assert.ok(notes.some(n => n.includes("kept stored fixture 401947474")));
  assert.equal((await run([], result.text)).changed, false);
  games[target] = { ...original, date: "bad date" };
  assert.equal((await run([], result.text)).text, result.text);
  assert.ok(notes.some(n => n.includes("UTC kickoff 401947474")));
  assert.equal((await run([valid], before)).text, before);
});

test("Coupe de France automatically registers the next eight ties once, then accepts results and preserves IDs", async () => {
  const { cup, winners, run, notes } = scenario("CDF");
  assert.equal(winners.length, 16);
  const events = Array.from({ length: 8 }, (_, i) =>
    event(500000001 + i, winners[i * 2]!, winners[i * 2 + 1]!, "round-of-16", "2027-02-10T19:00Z"));
  const first = await run(events);
  const { season, overrides } = JSON.parse(first.text);
  assert.equal(season.draw.length, 8);
  assert.equal(cupLayout(cup, 2026).byId.has(500000001), false);
  const again = await run([...events].reverse(), first.text);
  assert.equal(again.text, first.text);
  assert.equal(again.changed, false);
  events[0] = event(500000001, winners[0]!, winners[1]!, "round-of-16", "2027-02-11T19:00Z", { home: 3, away: 1 });
  const next = await run(events, first.text);
  assert.equal(next.scope, "update");
  const draw = parseStoredCup(cup, 2026, JSON.parse(next.text).season, overrides);
  assert.deepEqual(draw.real.find(t => t.legs[0]!.id === 500000001)?.legs[0]?.result, { home: 3, away: 1 });
  assert.equal(notes.length, 0);
  const mismatch = await run([event(500000001, winners[1]!, winners[0]!, "round-of-16", "2027-02-10T19:00Z"), ...events.slice(1)], next.text);
  assert.ok(mismatch.failed);
  assert.equal(mismatch.text, next.text);
  assert.ok((await run(events.slice(1), next.text)).failed);
  season.draw[0].homeId = season.draw[1].homeId;
  assert.throws(() => parseStoredCup(cup, 2026, season, overrides), /conflicting draw/);
});

test("unmapped, duplicate, undecided and eliminated clubs need review without blocking ordinary results", async () => {
  const { winners, overrides, run, notes } = scenario("DFB");
  const semi = (id: number, home: number, slug = "semifinals") =>
    event(id, home, winners[1]!, slug, "2027-04-01T18:00Z");
  const a = semi(500000001, winners[0]!);
  const b = semi(500000002, winners[2]!);
  for (const extra of [[semi(500000003, 99999999)], [semi(500000004, winners[0]!, "unknown")], [a, b]]) {
    const result = await run(extra);
    assert.equal(result.failed, false);
    assert.equal(JSON.parse(result.text).season.draw, undefined);
    assert.ok(notes.pop()?.includes("Review"));
  }
  const pair = JSON.parse((await run([a])).text);
  const feeder = cupLayout(CUPS.find(c => c.code === "DFB")!, 2026).rounds
    .find(r => r.round.key === "quarterFinals")!.games.find(g => g.homeId === winners[0])!;
  assert.deepEqual(pair.season.fixtures.find((g: Fact) => g.id === feeder.id).score, { home: 1, away: 0 });
  // An editorial correction can also establish the qualifier. A later
  // provider refresh must keep accepting the published pairing.
  overrides.fixtures = [{ id: feeder.id, status: "finished", score: { home: 0, away: 2 } }];
  const corrected = semi(500000005, feeder.awayId);
  const first = await run([corrected]);
  assert.equal(JSON.parse(first.text).season.draw[0].homeId, feeder.awayId);
  assert.equal((await run([corrected], first.text)).failed, false);
  for (const away of [1, 2]) {
    overrides.fixtures = [{ id: feeder.id, status: "finished", score: { home: 1, away } }];
    assert.equal(JSON.parse((await run([a])).text).season.draw, undefined);
  }
});

test("Copa del Rey requires reversed legs, validates aggregate penalties and advances winners across several new rounds", async () => {
  const { cup, winners, run, notes } = scenario("CDR");
  const quarters = [0, 2, 4, 6].map(i => event(500000001 + i, winners[i]!, winners[i + 1]!,
    "quarterfinals", "2027-02-01T20:00Z", { home: 2, away: 1 }));
  const semis = [0, 4].flatMap(i => [
    event(500000010 + i, winners[i]!, winners[i + 2]!, "semifinals", "2027-03-01T20:00Z", { home: 2, away: 0 }),
    event(500000011 + i, winners[i + 2]!, winners[i]!, "semifinals", "2027-03-15T20:00Z", { home: 2, away: 0 }, { home: 4, away: 5 }),
  ]);
  const final = event(500000020, winners[0]!, winners[4]!, "final", "2027-05-01T20:00Z");
  const { season, overrides } = JSON.parse((await run([final, ...semis.reverse(), ...quarters])).text);
  assert.equal(notes.length, 0);
  assert.equal(season.draw.length, 9);
  const real = parseStoredCup(cup, 2026, season, overrides).real;
  assert.equal(real.at(-1)?.round, "final");
  assert.deepEqual(real.at(-2)?.legs.map(l => l.matchday), [1, 2]);
  const incomplete = JSON.parse((await run([...quarters, semis[0]!])).text);
  assert.equal(incomplete.season.draw.length, 4);
  assert.ok(notes.pop()?.includes("semiFinals"));
});

test("Coppa Italia fills an existing open slot only along its fixed bracket", async () => {
  const cup = CUPS.find(c => c.code === "CIT")!;
  const season = JSON.parse(readFileSync("src/data/seasons/CIT/2026.json", "utf8"));
  const overrides = { version: 1, code: "CIT", year: 2026, deductions: {}, fixtures: [] };
  const { byId } = cupLayout(cup, 2026);
  const run = (home: number) => updateSeason(cup, 2026, { season, overrides }, undefined, [{
    name: "recorded",
    async fetch(c, y, report, context) {
      const facts = espnFacts(c, y, [event(401912254, home, 109, "quarterfinals", "2027-02-20T19:45Z")], report, context);
      return season.fixtures.map((f: Fact) => {
        if (f.id === 401912254) return facts[0]!;
        if (f.id === 401912496 || f.id === 401912239) return { ...f, status: "finished", score: { home: 1, away: 0 } };
        return f;
      });
    },
  }], Date.now(), () => {});
  const next = JSON.parse((await run(105)).text).season;
  assert.equal(next.fixtures.length, byId.size);
  assert.equal(cupLayout(cup, 2026, next.draw).byId.get(401912254)?.homeId, 105);
  assert.equal(JSON.parse((await run(104)).text).season.draw, undefined);
});

test("UEFA league-phase standings determine playoff eligibility, winners join the top eight", async () => {
  const league = getLeagueByCode("UECL")!;
  const season = JSON.parse(readFileSync("src/data/seasons/UECL/2026.json", "utf8"));
  const overrides = { version: 1, code: "UECL", year: 2026, deductions: {}, fixtures: [] };
  const { data } = parseStoredSeason(league, 2026, season, overrides);
  const table = computeStandings(data.teams, data.fixtures, Object.fromEntries(data.fixtures.map(f => [f.id, f.result!])), { tiebreakers: league.tiebreakers });
  const id = (rank: number) => table[rank - 1]!.teamId;
  const games = data.fixtures.map(f => event(f.id, f.homeId, f.awayId, "league-phase", f.utcDate, f.result!));
  const tie = (a: number, b: number, round: string, month: string, key: number) => [
    event(key, id(b), id(a), round, "2027-" + month + "-10T19:00Z", { home: 0, away: 2 }),
    event(key + 1, id(a), id(b), round, "2027-" + month + "-17T19:00Z", { home: 1, away: 0 }),
  ];
  const run = (extra: EspnEvent[], prior?: string) => updateSeason(league, 2026, { season, overrides }, prior, [{
    name: "recorded",
    fetch: async (c, y, report, context) => espnFacts(c, y, [...games, ...extra], report, context),
  }], Date.now(), () => {});
  const playoff = tie(9, 24, "knockout-round-playoffs", "02", 500000001);
  const valid = [...playoff, ...tie(7, 9, "round-of-16", "03", 500000003)];
  const result = await run(valid);
  const read = (text: string) => parseStoredSeason(league, 2026, JSON.parse(text).season, overrides).data;
  assert.deepEqual(read(result.text).postseason?.map(f => f.matchday), [1, 2, 3, 4]);
  assert.equal((await run(valid, result.text)).changed, false);
  assert.equal(read((await run(tie(9, 25, "knockout-round-playoffs", "02", 500000005))).text).postseason, undefined);
  assert.equal(read((await run([...playoff, ...tie(1, 9, "round-of-16", "03", 500000007)])).text).postseason?.length, 2);
});
