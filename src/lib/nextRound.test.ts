import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { COMPETITIONS, continents } from "../config/competitions.ts";
import { getCupBySlug } from "../config/cups.ts";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { leagueOutlook } from "./clubOutlook.ts";
import { withClubPages } from "./clubs.ts";
import { countryTag, filterPicker, pickerGroups, pickerItems } from "./competitionPicker.ts";
import type { CupData } from "./cupData.ts";
import type { LeagueData } from "./leagueData.ts";
import {
  advanceChance,
  CUP_SHOWN,
  cupNextRound,
  dayKey,
  FAV_AWAY,
  FAV_HOME,
  favourite,
  groupByDay,
  leagueNextRound,
  roundGameData,
  shownGames,
  wholePercents,
} from "./nextRound.ts";
import { dayRange } from "./roundText.ts";

const pl = getLeagueByCode("PL")!;
const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
const plData: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:2026", seasonYear: 2026, source: "live" };
const plOutlook = leagueOutlook(pl, plData, 300)!;
const firstOpen = plData.fixtures.filter((f) => !f.result).sort((a, b) => a.utcDate.localeCompare(b.utcDate))[0]!;
const beforeRound = Date.parse(firstOpen.utcDate) - 3_600_000;

describe("Next up: a league's next round", () => {
  const next = leagueNextRound(pl, plData, plOutlook, beforeRound)!;

  it("is every game of the next matchday, in kick-off order, each linked to its match page", () => {
    assert.ok("matchday" in next.round);
    const md = next.round.matchday;
    const left = plData.fixtures.filter((f) => !f.result && f.matchday === md && Date.parse(f.utcDate) > beforeRound);
    assert.equal(next.total, left.length);
    assert.equal(next.games.length, left.length, "a league shows its whole round");
    assert.deepEqual(
      next.games.map((g) => g.kickoff),
      [...next.games.map((g) => g.kickoff)].sort(),
    );
    for (const g of next.games) {
      assert.match(g.href, /^\/premier-league\/match\/[a-z0-9-]+-vs-[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/);
      const sum = g.odds!.home + g.odds!.draw + g.odds!.away;
      assert.ok(Math.abs(sum - 1) < 1e-9);
    }
    assert.equal(next.cup, false);
    assert.equal(next.timeZone, "Europe/London");
  });

  it("is none once the season's games are all under way or played", () => {
    const later = Date.parse(plData.fixtures.map((f) => f.utcDate).sort().at(-1)!) + 1;
    assert.equal(leagueNextRound(pl, plData, plOutlook, later), undefined);
  });

  it("without a season model (a continental competition): the same games, without chances", () => {
    const bare = leagueNextRound(pl, plData, null, beforeRound)!;
    assert.deepEqual(
      bare.games.map((g) => g.id),
      next.games.map((g) => g.id),
    );
    assert.ok(bare.games.every((g) => g.odds === undefined && roundGameData(g)[5] === null));
  });

  it("skips a lone game moved from an earlier round", () => {
    const moved: Fixture = { ...firstOpen, id: 999_999, matchday: 1, utcDate: new Date(beforeRound + 600_000).toISOString() };
    const other = leagueNextRound(pl, { ...plData, fixtures: [...plData.fixtures, moved] }, plOutlook, beforeRound)!;
    assert.deepEqual(other.round, next.round);
  });

  it("packs each game small: short names, ESPN crests as '=', whole percentages adding up to 100", () => {
    const [id, kickoff, home, away, venue, pct, href] = roundGameData(next.games[0]!);
    assert.equal(id, next.games[0]!.id);
    assert.equal(kickoff, next.games[0]!.kickoff);
    assert.equal(home[1], next.games[0]!.home.shortName);
    assert.ok(home[3] === "=" || home[3] === "" || home[3].startsWith("http"));
    assert.equal(typeof venue, "string");
    assert.equal(pct![0] + pct![1] + pct![2], 100);
    assert.equal(href, next.games[0]!.href);
    assert.ok(away);
  });
});

describe("Next up: grouping by day", () => {
  it("groups games by their day in the time zone, days and games in kick-off order", () => {
    const games = ["2026-12-06T20:00:00Z", "2026-12-05T12:30:00Z", "2026-12-05T15:00:00Z", "2026-12-06T23:30:00Z"].map((kickoff, id) => ({ id, kickoff }));
    const london = groupByDay(games, (g) => g.kickoff, "Europe/London");
    assert.deepEqual(
      london.map((d) => [d.day, d.games.map((g) => g.id)]),
      [
        ["2026-12-05", [1, 2]],
        ["2026-12-06", [0, 3]],
      ],
    );
    // 23:30 UTC on the 6th is the 7th in Madrid's winter (UTC+1).
    const madrid = groupByDay(games, (g) => g.kickoff, "Europe/Madrid");
    assert.deepEqual(
      madrid.map((d) => [d.day, d.games.length]),
      [
        ["2026-12-05", 2],
        ["2026-12-06", 1],
        ["2026-12-07", 1],
      ],
    );
    assert.equal(dayKey("2026-12-06T02:00:00Z", "America/Sao_Paulo"), "2026-12-05");
  });

  it("writes the round's dates as one day or a range", () => {
    assert.equal(dayRange("2026-12-05T12:30:00Z", "2026-12-05T20:00:00Z", "en-GB", "Europe/London"), "Sat 5 Dec");
    assert.equal(dayRange("2026-12-05T12:30:00Z", "2026-12-07T20:00:00Z", "en-GB", "Europe/London"), "Sat 5 Dec – Mon 7 Dec");
  });
});

describe("Next up: a cup's round", () => {
  it("shows the next CUP_SHOWN games by kick-off and counts the rest", () => {
    const games = Array.from({ length: 23 }, (_, i) => ({ k: new Date(Date.UTC(2026, 11, 5 + (i % 3), 12 + i)).toISOString() }));
    const cup = shownGames(games, (g) => g.k, true);
    assert.equal(CUP_SHOWN, 10);
    assert.equal(cup.shown.length, 10);
    assert.equal(cup.total, 23);
    assert.equal(cup.total - cup.shown.length, 13, "13 more on the cup's page");
    assert.deepEqual(
      cup.shown.map((g) => g.k),
      [...games.map((g) => g.k)].sort().slice(0, 10),
    );
    const small = shownGames(games.slice(0, 7), (g) => g.k, true);
    assert.equal(small.shown.length, 7);
    assert.equal(small.total, 7);
    const league = shownGames(games, (g) => g.k, false);
    assert.equal(league.shown.length, 23, "a league's round is never cut");
  });

  it("finds the round of the soonest game to come, with each club's chance to go through", () => {
    const fa = getCupBySlug("fa-cup")!;
    const now = Date.parse("2026-11-30T12:00:00Z");
    const teams: Team[] = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, shortName: `C${i + 1}`, tla: `C${i + 1}` }));
    const strengths = Object.fromEntries(teams.map((t) => [t.id, { attack: 1 + t.id / 30, defence: 1 - t.id / 60 }]));
    const leg = (id: number, round: number, home: number, away: number, day: number, played = false): Fixture => ({
      id,
      matchday: round,
      utcDate: new Date(now + day * 86_400_000).toISOString(),
      homeId: home,
      awayId: away,
      result: played ? { home: 1, away: 0 } : null,
    });
    // First round: two played; second round: 12 ties to come over three days.
    const real = [
      { round: "firstRound" as const, homeId: 1, awayId: 2, legs: [leg(1, 1, 1, 2, -7, true)] },
      { round: "firstRound" as const, homeId: 3, awayId: 4, legs: [leg(2, 1, 3, 4, -7, true)] },
      ...Array.from({ length: 12 }, (_, i) => ({ round: "secondRound" as const, homeId: 5 + 2 * i, awayId: 6 + 2 * i, legs: [leg(10 + i, 2, 5 + 2 * i, 6 + 2 * i, 4 + (i % 3))] })),
    ];
    const data: CupData = { teams, real, entrants: {}, roundDates: {}, divisions: {}, strengths, season: "2026/27", seasonKey: "FAC:2026", source: "live" };
    const next = cupNextRound(fa, data, now)!;
    assert.ok("cupRound" in next.round);
    assert.equal(next.round.cupRound.key, "secondRound");
    assert.equal(next.round.next?.key, "thirdRound");
    assert.equal(next.total, 12);
    assert.equal(next.games.length, CUP_SHOWN);
    assert.ok(next.games.every((g) => g.href === "/fa-cup"));
    for (const g of next.games) {
      const a = next.advance!.get(g.home.id)!;
      const b = next.advance!.get(g.away.id)!;
      assert.ok(Math.abs(a + b - 1) < 1e-9);
      // Going through: the win, plus half the draws (extra time and penalties).
      assert.ok(Math.abs(a - (g.odds!.home + g.odds!.draw / 2)) < 1e-6);
    }
  });

  it("works out a two-legged tie's chance from the first leg's result", () => {
    const even = { home: 1.3, away: 1.3 };
    // Level before the second leg at a neutral-like level of strength: a toss.
    const level = advanceChance([{ xg: even, homeFirst: true, result: { home: 1, away: 1 } }, { xg: even, homeFirst: false }], 0);
    assert.ok(Math.abs(level - 0.5) < 1e-9);
    const ahead = advanceChance([{ xg: even, homeFirst: true, result: { home: 3, away: 0 } }, { xg: even, homeFirst: false }], 0);
    assert.ok(ahead > 0.9);
    const both = advanceChance([{ xg: { home: 2, away: 0.8 }, homeFirst: true }, { xg: { home: 2, away: 0.8 }, homeFirst: false }], 0);
    assert.ok(Math.abs(both - 0.5) < 1e-9, "a home edge each way cancels out");
  });
});

describe("Next up: the Fav chip", () => {
  it("marks a home side at 55% or more, an away side at 40% or more", () => {
    assert.equal(FAV_HOME, 0.55);
    assert.equal(FAV_AWAY, 0.4);
    assert.equal(favourite({ home: 0.55, away: 0.2 }), "home");
    assert.equal(favourite({ home: 0.549, away: 0.2 }), undefined);
    assert.equal(favourite({ home: 0.3, away: 0.4 }), "away");
    assert.equal(favourite({ home: 0.35, away: 0.399 }), undefined);
  });

  it("rounds the three chances to whole percentages adding up to 100", () => {
    assert.deepEqual(wholePercents({ home: 0.44, draw: 0.25, away: 0.31 }), [44, 25, 31]);
    assert.deepEqual(wholePercents({ home: 0.444, draw: 0.253, away: 0.303 }), [45, 25, 30], "the largest remainder takes the missing point");
    assert.deepEqual(wholePercents({ home: 1 / 3, draw: 1 / 3, away: 1 / 3 }), [34, 33, 33]);
    for (const p of [0.1, 0.27, 0.495, 0.611]) {
      const [h, d, a] = wholePercents({ home: p, draw: (1 - p) / 2, away: (1 - p) / 2 });
      assert.equal(h + d + a, 100);
    }
  });
});

describe("Next up: the competition picker", () => {
  const names: Record<string, string> = { UEFA: "UEFA", CONMEBOL: "CONMEBOL" };
  const groups = pickerGroups("en", (c) => names[c] ?? c);

  it("lists every competition of continents(), once, by continent in the menus' order", () => {
    assert.deepEqual(
      groups.map((g) => g.continent),
      continents().map((g) => g.continent),
    );
    const slugs = pickerItems(groups).map((i) => i.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    assert.deepEqual([...slugs].sort(), continents().flatMap((g) => g.countries.flatMap((c) => c.leagues.map((l) => l.slug))).sort());
    assert.equal(slugs.length, COMPETITIONS.length);
  });

  it("puts the federation first in its continent, then the countries alphabetically, each with its competitions in config order", () => {
    for (const g of groups) {
      const fed = g.countries.filter((c) => c.federation);
      assert.deepEqual(g.countries.slice(0, fed.length), fed);
      const rest = g.countries.slice(fed.length).map((c) => c.label);
      assert.deepEqual(rest, [...rest].sort((a, b) => a.localeCompare(b, "en")));
      for (const c of g.countries) {
        const config = continents()
          .flatMap((x) => x.countries)
          .find((x) => x.country === c.country)!;
        assert.deepEqual(
          c.items.map((i) => i.slug),
          config.leagues.map((l) => l.slug),
        );
      }
    }
    assert.equal(groups[0]!.countries[0]!.country, "UEFA");
    assert.equal(groups.find((g) => g.continent === "South America")!.countries[0]!.country, "CONMEBOL");
  });

  it("tags countries by code, federations with none (a globe), and marks cups", () => {
    assert.equal(countryTag("gb-eng"), "ENG");
    assert.equal(countryTag("br"), "BR");
    const all = groups.flatMap((g) => g.countries);
    assert.ok(all.filter((c) => c.federation).every((c) => c.tag === ""));
    assert.ok(all.filter((c) => !c.federation).every((c) => /^[A-Z]{2,3}$/.test(c.tag)));
    const items = pickerItems(groups);
    assert.equal(items.find((i) => i.slug === "fa-cup")!.cup, true);
    assert.equal(items.find((i) => i.slug === "premier-league")!.cup, false);
  });

  it("filters with the competitions search (every word, accents ignored, the country too)", () => {
    const brasileirao = pickerItems(filterPicker(groups, "brasileirao")).map((i) => i.slug);
    assert.ok(brasileirao.length > 0);
    assert.ok(pickerItems(filterPicker(groups, "fa cup")).some((i) => i.slug === "fa-cup"));
    assert.ok(pickerItems(filterPicker(groups, "germany")).some((i) => i.slug === "dfb-pokal"));
    assert.deepEqual(filterPicker(groups, "zzzz"), []);
    assert.equal(pickerItems(filterPicker(groups, "  ")).length, COMPETITIONS.length);
  });
});
