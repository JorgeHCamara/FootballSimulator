import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { localCrest } from "../lib/crestImage.ts";
import type { LeagueSnapshots } from "../lib/snapshots.ts";
import { POLLS } from "./polls.ts";

test("2026/27 polls keep stable links and the league order shown on home", () => {
  assert.deepEqual(POLLS.map(p => [p.id, p.code, p.country, p.clubs.length]), [
    ["premier-league-2026-27-best-fans", "PL", "gb-eng", 20],
    ["bundesliga-2026-27-best-fans", "BL1", "de", 18],
    ["la-liga-2026-27-best-fans", "PD", "es", 20],
  ]);
});

for (const { code, league, clubs } of POLLS) {
  test(`${league} ballot includes every 2026/27 club once, alphabetically and with a local crest`, () => {
    const source = new URL(`../data/snapshots/${code}.json`, import.meta.url);
    const history: LeagueSnapshots = JSON.parse(readFileSync(source, "utf8"));
    const season = history.seasons[`${code}:espn:2026`]!;
    const ids = Object.keys(season.snapshots[0]!.teams).map(Number);
    assert.deepEqual(clubs.map(c => c.id).sort((a, b) => a - b), ids.sort((a, b) => a - b));

    const names = clubs.map(c => c.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en")));
    for (const club of clubs) {
      const badge = localCrest(club.crest);
      assert.ok(badge && existsSync(new URL(`../../public${badge}`, import.meta.url)), club.name);
    }
  });
}
