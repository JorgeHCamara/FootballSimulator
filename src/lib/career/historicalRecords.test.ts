import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { it } from "node:test";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { newCareer, type CareerState, type SeasonRecord } from "./game.ts";
import { historicalMoments, historicalRecords } from "./historicalRecords.ts";
import { nations } from "./national.ts";
import { ballon, clubBook, cupBook, leagueBook, nationBook, type Benchmark } from "./recordBook.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
function player(country = "Brazil") {
  return newCareer(data, { seed: 17, country, name: "Jorginho", number: 11, foot: "right", position: "ST", speed: "intense" });
}

const line = (apps: number, goals: number) => ({ apps, goals, assists: 0, cleanSheets: 0 });
const cup = (name: string, apps: number, goals: number) =>
  ({ name, ...line(apps, goals), winner: 0, games: [], topScorer: false });

function year(state: CareerState, changes: Partial<SeasonRecord> = {}) {
  const s: SeasonRecord = {
    age: state.age++, club: 360, league: "PL", ovr: 87, minutes: 0.8, ...line(34, 0),
    title: false, place: 2, promoted: false, relegated: false, loan: false,
    captain: false, value: 0, table: [], ...changes,
  };
  const { club, league, loan } = s;
  state.blocks.push({ club, league, q: data.club.get(club)!.q, loan, seasons: [s] });
  return s.age;
}

it("provides sourced benchmarks for every playable nation and division, and only known clubs", () => {
  assert.deepEqual(Object.keys(nationBook).sort(), Object.keys(nations).sort());
  assert.deepEqual(Object.keys(leagueBook).sort(), data.leagues.map(l => l.code).sort());
  for (const id of Object.keys(clubBook)) assert.ok(data.club.has(+id), id);
  const marks: Benchmark[] = [ballon, ...Object.values(leagueBook)];
  for (const book of [clubBook, nationBook, cupBook]) {
    for (const entry of Object.values(book)) marks.push(...Object.values(entry));
  }
  for (const mark of marks) {
    assert.ok(mark.holder.trim());
    assert.ok(mark.value > 0 && Number.isInteger(mark.value), mark.holder);
    assert.equal(new URL(mark.source).protocol, "https:");
  }
});

it("credits the loan club, combines United spells and announces each crossing only once", () => {
  const state = player("Canada");
  assert.deepEqual(historicalRecords(state), []);
  for (let i = 0; i < 6; i++) year(state, { goals: 23 });
  year(state, { club: 124, league: "BL1", loan: true, goals: 14 });
  for (let i = 0; i < 4; i++) year(state, { goals: 23 });
  const equal = year(state, { goals: 23 });
  const broken = year(state, { goals: 15 });
  const later = year(state, { goals: 2 });
  const saved = structuredClone(state);
  assert.deepEqual(historicalMoments(state, equal - 1), []);
  assert.deepEqual(historicalMoments(state, equal).map(r => [r.status, r.total, r.reference.holder]), [["equal", 253, "Wayne Rooney"]]);
  assert.deepEqual(historicalMoments(state, broken).map(r => [r.status, r.total]), [["broken", 268]]);
  assert.deepEqual(historicalMoments(state, later), []);
  const records = historicalRecords(state);
  assert.equal(records.find(r => r.scope.id === 124 && r.stat === "goals")?.total, 14);
  assert.equal(records.find(r => r.scope.id === 360 && r.stat === "goals")?.total, 270);
  assert.deepEqual(state, saved);
  assert.deepEqual(historicalRecords(JSON.parse(JSON.stringify(state))), records);
});

it("tracks the proposed Spanish and German club comparisons and keeps Sport's totals after promotion", () => {
  for (const [club, league, goals, target] of [[83, "PD", 613, 672], [86, "PD", 287, 450], [132, "BL1", 421, 568]] as const) {
    const state = player();
    for (let left = goals; left > 0; left -= 34) year(state, { club, league, goals: Math.min(34, left) });
    const row = historicalRecords(state).find(r => r.scope.id === club && r.stat === "goals");
    assert.deepEqual([row?.total, row?.reference.value, row?.status], [goals, target, "chasing"]);
  }
  const state = player();
  year(state, { club: 7635, league: "BSB", goals: 31, promoted: true, leagueStats: line(34, 31) });
  year(state, { club: 7635, league: "BSA", goals: 24, leagueStats: line(34, 24) });
  const records = historicalRecords(state);
  assert.deepEqual(records.filter(r => r.scope.id === 7635).map(r => [r.total, r.reference.value]), [[55, 202], [68, 732]]);
  assert.deepEqual(records.filter(r => r.scope.kind === "league").map(r => [r.scope.id, r.status]), [["BSB", "equal"], ["BSA", "chasing"]]);
});

it("keeps single-season goals apart from cups, combined totals and incomplete older data", () => {
  const state = player();
  year(state, { goals: 41 }); // Legacy total only
  assert.ok(!historicalRecords(state).some(r => r.scope.kind === "league"));
  year(state, { goals: 43, leagueStats: line(32, 32), cups: [cup("FA Cup", 4, 11)] });
  const age = year(state, { goals: 37, leagueStats: line(34, 37) });
  year(state, { goals: 39, leagueStats: line(34, 39) });
  const record = historicalRecords(state).find(r => r.scope.kind === "league")!;
  assert.equal(record.total, 39);
  assert.equal(record.bestAge, age + 1);
  assert.equal(record.brokenAge, age);
  assert.equal(record.equalAge, undefined);
  assert.equal(historicalMoments(state, age)[0]?.total, 37);
  assert.deepEqual(historicalMoments(state, age + 1), []);
  assert.equal(historicalRecords(state).find(r => r.scope.id === 360 && r.stat === "goals")?.total, 160);
});

it("counts national caps and goals once and separates World Cup totals from a single edition", () => {
  const state = player();
  const tournament = { winner: "BR", won: true, games: [] };
  year(state, { international: line(12, 15), tournament: { ...tournament, ...line(8, 13), cup: "world", year: 2026 } });
  year(state, { international: line(6, 2), tournament: { ...tournament, ...line(0, 0), cup: "world", year: 2030 } });
  year(state, { international: line(10, 8), tournament: { ...tournament, ...line(6, 6), cup: "copa", year: 2032 } });
  const age = year(state, { international: line(12, 7), tournament: { ...tournament, ...line(7, 5), cup: "world", year: 2034 } });
  const records = historicalRecords(state);
  assert.deepEqual(records.filter(r => r.scope.id === "Brazil").map(r => [r.stat, r.total]), [["goals", 32], ["apps", 40]]);
  assert.deepEqual(records.filter(r => r.scope.kind === "cup").map(r => [r.stat, r.total, r.status]),
    [["goals", 18, "broken"], ["season", 13, "equal"], ["apps", 15, "chasing"]]);
  assert.deepEqual(historicalMoments(state, age).map(r => r.reference.holder), ["Miroslav Klose"]);
});

it("combines the same continental competition across clubs and separates Libertadores from Champions League", () => {
  const state = player();
  year(state, { goals: 35, cups: [cup("Champions League", 10, 17)] });
  year(state, { club: 83, league: "PD", goals: 27, cups: [cup("Champions League", 8, 10)] });
  year(state, { club: 819, league: "BSA", goals: 31, cups: [cup("Libertadores", 13, 18)] });
  const records = historicalRecords(state);
  const lines = (id: string) => records.filter(r => r.scope.id === id).map(r => [r.stat, r.total]);
  assert.deepEqual(lines("Champions League"), [["season", 17], ["goals", 27], ["apps", 18]]);
  assert.deepEqual(lines("Libertadores"), [["season", 18], ["goals", 18], ["apps", 13]]);
  assert.equal(records.find(r => r.scope.id === 819 && r.stat === "goals")?.total, 31);
});

it("counts Ballon d'Or wins separately from FIFA and scorer awards", () => {
  const state = player();
  year(state, { awards: [{ kind: "fifa" }, { kind: "scorer", competition: "PL", goals: 29 }] });
  for (let i = 0; i < 8; i++) year(state, { awards: [{ kind: "ballon" }, { kind: "fifa" }] });
  const age = year(state, { awards: [{ kind: "ballon" }] });
  assert.equal(historicalMoments(state, age - 1)[0]?.status, "equal");
  assert.equal(historicalMoments(state, age)[0]?.status, "broken");
  assert.equal(historicalMoments(state, age)[0]?.total, 9);
});

it("accounts for every playable club once across the five research batches", () => {
  const ledger = readFileSync(new URL("../../../docs/career-club-research.csv", import.meta.url), "utf8");
  const ids = new Set<number>();
  const batches = new Set<string>();
  const scope = (mark?: Benchmark) =>
    !mark ? "unavailable" : mark.coverage ? "period" : mark.leagueOnly ? "league" : "club";
  for (const row of ledger.trim().split(/\r?\n/).slice(1)) {
    const [batch, division, id, name, goals, apps, profile] = row.split(",");
    assert.ok(batch && division && id && name && goals && apps && profile, row);
    assert.ok(!ids.has(+id), name);
    ids.add(+id);
    batches.add(batch);
    assert.equal(data.club.get(+id)?.name, name);
    assert.ok(data.leagues.some(l => l.code === division));
    assert.equal(new URL(profile).protocol, "https:");
    const book = clubBook[+id];
    assert.deepEqual([scope(book?.goals), scope(book?.apps)], [goals, apps], name);
    for (const mark of Object.values(book ?? {}) as Benchmark[]) {
      if (mark.leagueOnly && mark.leagueOnly !== "all") assert.ok(data.leagues.some(l => l.code === mark.leagueOnly), name);
    }
  }
  assert.deepEqual(batches, new Set(["1", "2", "3", "4", "5"]));
  assert.deepEqual(ids, new Set(data.club.keys()));
});

it("excludes cups, missing splits and other divisions from Brighton's Premier League benchmark", () => {
  const state = player();
  year(state, { club: 331, league: "ELC", ...line(30, 18), leagueStats: line(30, 18) });
  year(state, { club: 331, ...line(30, 10) });
  const equal = year(state, { club: 331, ...line(36, 37), leagueStats: line(32, 33), cups: [cup("FA Cup", 4, 4)] });
  assert.deepEqual(historicalMoments(state, equal).filter(r => r.scope.id === 331).map(r => r.status), ["equal"]);
  year(state, { club: 331, ...line(2, 1), leagueStats: line(2, 1) });
  const rows = historicalRecords(state).filter(r => r.scope.id === 331);
  assert.equal(rows.find(r => r.stat === "goals")?.status, "broken");
  assert.deepEqual(rows.map(r => r.total), [34, 34]);
});

it("combines league-only spells across divisions and leaves missing metrics out", () => {
  const state = player();
  for (const league of ["EL1", "ELC"]) year(state, { club: 350, league, ...line(40, 15), leagueStats: line(35, 12) });
  year(state, { club: 3458, league: "BSA", goals: 10 });
  year(state, { club: 4936, league: "BSA", goals: 20 });
  const rows = historicalRecords(state);
  assert.deepEqual(rows.filter(r => r.scope.id === 350).map(r => r.total).sort(), [24, 70]);
  assert.deepEqual(rows.filter(r => r.scope.id === 3458).map(r => r.stat), ["goals"]);
  assert.ok(!rows.some(r => r.scope.id === 4936));
});
