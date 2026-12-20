import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { getLeagueByCode } from "../../src/config/leagues.ts";
import pl from "../../src/data/seasons/PL/2026.json" with { type: "json" };
import bsa from "../../src/data/seasons/BSA/2026.json" with { type: "json" };
import { publishedSchedule } from "../../src/lib/fixtureRegistry.ts";
import { clubById } from "../../src/lib/clubRegistry.ts";
import type { ApiMatch } from "../../src/lib/footballData.ts";
import type { EspnEvent } from "../../src/lib/espn.ts";
import { seasonPath } from "../../src/lib/seasonFiles.ts";
import { seasonLayout } from "../../src/lib/seasonLayout.ts";
import { espnFacts, footballDataFacts, type Fact } from "./importers.ts";
import { updateSeason } from "./update.ts";
import { publishSeasons } from "./publish.ts";

const league = getLeagueByCode("PL")!;
const byId = publishedSchedule("PL:espn:2026")!.byId;
const now = Date.parse("2026-12-19T18:00:00Z");
const overrides = { version: 1, code: "PL", year: 2026, fixtures: [], deductions: {} };
const seed = { season: pl, overrides };
const fixtures: Fact[] = pl.fixtures.map(({ id, status, utcDate, score }) =>
  ({ id, status: status as Fact["status"], utcDate, ...(score ? { score } : {}) }));
const upcoming = fixtures.find(g => g.status === "scheduled")!;
const completed = fixtures.find(g => g.score)!;
const finished: Fact = { ...upcoming, status: "finished", score: { home: 2, away: 1 } };
const provider = (facts: Fact[]) => ({ name: "recorded", fetch: async () => facts });

test("ESPN ignores obsolete postponements, rejects rekeys and checks participants and final scores", () => {
  const game = byId.get(completed.id)!;
  const event: EspnEvent = {
    id: String(game.id), date: completed.utcDate, season: { year: 2026 },
    status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
    competitions: [{ competitors: [
      { team: { id: String(game.homeId), displayName: "Home" }, homeAway: "home", score: "2" },
      { team: { id: String(game.awayId), displayName: "Away" }, homeAway: "away", score: "1" },
    ] }],
  };
  const old = { ...event, date: "2026-06-02T12:00Z", id: "1",
    status: { type: { name: "STATUS_POSTPONED", state: "pre", completed: false } } };
  assert.deepEqual(espnFacts(league, 2026, [old, event]), [{ ...completed, score: { home: 2, away: 1 } }]);
  assert.throws(() => espnFacts(league, 2026, [old]), /review ESPN/);
  const home = event.competitions[0]!.competitors[0]!;
  delete home.score;
  assert.throws(() => espnFacts(league, 2026, [event]), /Missing score/);
  home.team.id = String(game.awayId);
  assert.throws(() => espnFacts(league, 2026, [event]), /review ESPN/);
});

test("a complete reconciled backup can take over from a partial primary without losing venues", async () => {
  const side = (id: number) => ({ id: 1_000_000 + id, name: clubById(id)!.name });
  const matches: ApiMatch[] = fixtures.map(({ id, utcDate, score, status }, i) => {
    const game = byId.get(id)!;
    return { id: i + 1, utcDate, homeTeam: side(game.homeId), awayTeam: side(game.awayId),
      matchday: null, season: { id: 12, startDate: "2026-08-01", endDate: "2027-05-30" },
      status: score ? "FINISHED" : status === "live" ? "IN_PLAY" : "TIMED",
      score: { fullTime: score ?? { home: null, away: null } } };
  });
  const backup = footballDataFacts(league, 2026, matches.reverse());
  const errors: string[] = [];
  const first = await updateSeason(league, 2026, seed, undefined, [provider(fixtures.slice(1)), provider(backup)], now, e => errors.push(e));
  assert.equal(errors.length, 1);
  assert.deepEqual(JSON.parse(first.text), seed);
  assert.throws(() => footballDataFacts(league, 2027, matches), /Wrong/);
  const second = await updateSeason(league, 2026, seed, first.text, [provider(fixtures)], now, assert.fail);
  assert.equal(second.changed, false);
  assert.equal(second.scope, undefined);
});

test("a saved final cannot regress and corrections still publish during a provider outage", async () => {
  const prior = JSON.stringify(seed);
  const reports: string[] = [];
  const stale = fixtures.map(f => f.id === completed.id ? { id: f.id, utcDate: f.utcDate, status: "scheduled" as const } : f);
  const kept = await updateSeason(league, 2026, seed, prior, [provider(stale)], now, s => reports.push(s));
  assert.equal(kept.text, prior);
  assert.match(reports[0]!, /kept stored score/);
  const patched = { ...seed, overrides: { ...overrides, deductions: { 359: 3 } } };
  const result = await updateSeason(league, 2026, patched, prior, [provider([])], now, s => reports.push(s));
  assert.equal(result.failed, true);
  assert.equal(result.scope, "correction");
  assert.deepEqual(JSON.parse(result.text), patched);

  // The effective score doesn't change until the editor removes the patch.
  const edited = { ...seed, overrides: { ...overrides, fixtures: [
    { id: upcoming.id, status: "awarded", score: { home: 3, away: 0 } },
  ] } };
  const finalFeed = provider(fixtures.map(f => f.id === upcoming.id ? finished : f));
  const masked = await updateSeason(league, 2026, edited, JSON.stringify(edited), [finalFeed], now, assert.fail);
  assert.equal(masked.changed, true);
  assert.equal(masked.scope, undefined);
  const unmasked = await updateSeason(league, 2026, seed, masked.text, [finalFeed], now, assert.fail);
  assert.equal(unmasked.scope, "correction");
  assert.deepEqual(JSON.parse(unmasked.text).season.fixtures.find((f: Fact) => f.id === upcoming.id).score, finished.score);
  await assert.rejects(updateSeason(league, 2026, seed, undefined, [], now, assert.fail), /No validated feed/);
});

test("a local Git origin receives only changed league files, with no main commit or index change", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "foot-season-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("init", "-q", "--bare", "remote.git");
  git("remote", "add", "origin", join(cwd, "remote.git"));
  for (const season of [pl, bsa]) {
    const path = join(cwd, "src/data/seasons", season.code);
    mkdirSync(path, { recursive: true });
    mkdirSync(join(cwd, "src/data/overrides"), { recursive: true });
    writeFileSync(join(path, "2026.json"), JSON.stringify(season));
    writeFileSync(join(cwd, "src/data/overrides", season.code + ".json"), JSON.stringify({ ...overrides, code: season.code }));
  }
  git("add", "src");
  const index = git("write-tree");
  const keys = ["PL:2026", "BSA:2026"];
  const run = (facts: Fact[], push = true) => publishSeasons(cwd, keys, [provider(facts)], push, now);
  assert.equal((await run(fixtures, false)).commit, undefined);
  assert.equal(git("ls-remote", "origin"), "");
  const broken = await publishSeasons(cwd, keys, [provider([])], true, now, true);
  assert.equal(broken.commit, undefined);
  assert.deepEqual(broken.failures, ["PL:2026"]);
  assert.equal(git("ls-remote", "origin"), "");
  const first = await publishSeasons(cwd, keys, [provider(fixtures)], true, now, true);
  const repeat = await publishSeasons(cwd, keys, [{ name: "offline", fetch: async () => assert.fail("Unexpected provider read") }], true, now, true);
  assert.deepEqual(repeat, { commit: undefined, notices: [], failures: [] });
  assert.equal(first.notices.length, 2);
  assert.equal(git("ls-tree", "-r", "--name-only", first.commit!), [seasonPath("BSA", 2026), seasonPath("PL", 2026), "vercel.json"].join("\n"));
  const guard = JSON.parse(git("show", first.commit + ":vercel.json"));
  assert.equal(guard.git.deploymentEnabled["season-data"], false);
  assert.ok(Object.values(guard.git.deploymentEnabled).every(value => value === false));
  assert.deepEqual(await run(fixtures), { commit: undefined, notices: [], failures: [] });
  const second = await run(fixtures.map(f => f.id === upcoming.id ? finished : f));
  assert.deepEqual(second.notices.map(n => [n.code, n.scope]), [["PL", "update"]]);
  assert.equal(git("diff", "--name-only", first.commit!, second.commit!), seasonPath("PL", 2026));
  assert.equal(git("write-tree"), index);
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(git("ls-remote", "--heads", "origin"), second.commit + "\trefs/heads/season-data");
});

test("changes to a previous tournament's shootout expire settled pages and respect overrides", async () => {
  const mx = getLeagueByCode("MX")!;
  const season = (await import("../../src/data/seasons/MX/2026.json", { with: { type: "json" } })).default;
  const patch = { ...overrides, code: "MX" };
  const pair = { season, overrides: patch };
  const raw = JSON.stringify(pair);
  const final = season.fixtures.find(f => f.penalties)!;
  const games = season.fixtures.map(({ venue, ...f }) => ({ ...f, status: f.status as Fact["status"] }));
  const apply = (change: object) => updateSeason(mx, 2026, {
    season, overrides: { ...patch, fixtures: [{ id: final.id, ...change }] },
  }, raw, [provider(games)], now, assert.fail);
  const fixed = await apply({ penalties: { home: 5, away: 4 } });
  assert.equal(fixed.scope, "correction");
  assert.equal((await apply({ status: "postponed" })).scope, "correction");
  await assert.rejects(apply({ penalties: { home: 2, away: 2 } }), /invalid penalties/);
  const reports: string[] = [];
  const conflict = games.map(f => f.id === final.id ? { ...f, penalties: { home: 5, away: 4 } } : f);
  const kept = await updateSeason(mx, 2026, pair, raw, [provider(conflict)], now, s => reports.push(s));
  assert.equal(kept.changed, false);
  assert.match(reports[0]!, /kept stored score/);
});

test("domestic feeds skip reviewed exhibitions, keep upheld results and validate both shootout scores", () => {
  const make = (code: string, id: number): EspnEvent => {
    const slot = seasonLayout(getLeagueByCode(code)!, 2026).byId.get(id)!;
    return { id: String(id), date: "2026-11-10T00:00Z", season: { year: 2026 },
      status: { type: { name: "STATUS_FINAL_PEN", state: "post", completed: true } },
      competitions: [{ competitors: [
        { team: { id: String(slot.homeId), displayName: "Home" }, homeAway: "home", score: "1", shootoutScore: 2 },
        { team: { id: String(slot.awayId), displayName: "Away" }, homeAway: "away", score: "1", shootoutScore: 4 },
      ] }] };
  };
  const mls = getLeagueByCode("MLS")!;
  const game = make("MLS", 401933555);
  const exhibition = { ...game, id: "401864004" };
  assert.deepEqual(espnFacts(mls, 2026, [game, exhibition]).map(g => g.penalties), [{ home: 2, away: 4 }]);
  assert.throws(() => espnFacts(mls, 2026, [{ ...game, id: "9999999" }]), /review ESPN event/);
  delete game.competitions[0]!.competitors[0]!.shootoutScore;
  assert.throws(() => espnFacts(mls, 2026, [game]), /Missing penalties/);

  const pn = getLeagueByCode("PN")!;
  const abandoned = make("PN", 401844023);
  abandoned.status.type = { name: "STATUS_ABANDONED", state: "post", completed: false };
  for (const side of abandoned.competitions[0]!.competitors) delete side.shootoutScore;
  assert.equal(espnFacts(pn, 2026, [abandoned])[0]?.status, "finished");
});
