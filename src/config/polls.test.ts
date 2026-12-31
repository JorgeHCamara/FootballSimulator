import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { localCrest } from "../lib/crestImage.ts";
import type { LeagueSnapshots } from "../lib/snapshots.ts";
import { POLL_LIST, UNITED_POLL } from "./pollList.ts";
import { POLLS } from "./polls.ts";

const fans = POLLS.filter(p => p.kind === "fans");

test("League polls keep stable links and the league order shown on home", () => {
  assert.deepEqual(fans.map(p => [p.id, p.code, p.country, p.clubs.length]), [
    ["premier-league-2026-27-best-fans", "PL", "gb-eng", 20],
    ["bundesliga-2026-27-best-fans", "BL1", "de", 18],
    ["la-liga-2026-27-best-fans", "PD", "es", 20],
    ["brasileirao-2027-best-fans", "BSA", "br", 20],
  ]);
});

test("Manchester United has its own Premier League question and two stable choices", () => {
  assert.deepEqual(POLLS.map(p => p.id), POLL_LIST.map(p => p.id));
  assert.equal(new Set(POLLS.map(p => p.id)).size, POLLS.length);
  assert.deepEqual(POLLS[4], UNITED_POLL);
  const premierLeague = fans.find(p => p.code === UNITED_POLL.code);
  assert.equal(premierLeague?.clubs.find(c => c.id === UNITED_POLL.clubId)?.name, UNITED_POLL.subject);
  assert.deepEqual(UNITED_POLL, {
    id: "manchester-united-2026-27-relegation", kind: "binary", subject: "Manchester United", clubId: 360,
    league: "Premier League", season: "2026/27", code: "PL", country: "gb-eng",
    options: [{ id: 1, key: "yes" }, { id: 2, key: "no" }],
  });
});

for (const { code, league, season: label, clubs } of fans) {
  test(`${league} ballot includes every ${label} club once, alphabetically and with a local crest`, () => {
    assert.equal(new Set(clubs.map(c => c.id)).size, clubs.length);
    if (code === "BSA") {
      assert.equal(label, "2027");
      assert.deepEqual(clubs.map(c => c.name), [
        "Athletico Paranaense", "Atlético Mineiro", "Bahia", "Corinthians", "Coritiba", "Cruzeiro",
        "Flamengo", "Fluminense", "Fortaleza", "Grêmio", "Juventude", "Mirassol", "Novorizontino",
        "Palmeiras", "Red Bull Bragantino", "Santos", "São Paulo", "Vasco", "Vila Nova", "Vitória",
      ]);
    } else {
      const source = new URL(`../data/snapshots/${code}.json`, import.meta.url);
      const history: LeagueSnapshots = JSON.parse(readFileSync(source, "utf8"));
      const season = history.seasons[`${code}:espn:2026`]!;
      const ids = Object.keys(season.snapshots[0]!.teams).map(Number);
      assert.deepEqual(clubs.map(c => c.id).sort((a, b) => a - b), ids.sort((a, b) => a - b));
    }

    const names = clubs.map(c => c.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en")));
    for (const club of clubs) {
      const badge = localCrest(club.crest);
      assert.ok(badge && existsSync(new URL(`../../public${badge}`, import.meta.url)), club.name);
    }
  });
}
