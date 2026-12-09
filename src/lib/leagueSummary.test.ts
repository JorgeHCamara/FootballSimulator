import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { leagueDataKeepSeconds } from "./leagueData.ts";
import { loadOddsCards, oddsCard, reportLeagues } from "./homeHub.ts";
import { oddsCardEntry, oddsCardSummary, readOddsCard, SUMMARY_VERSION } from "./leagueSummary.ts";
import type { LoadedReport } from "./oddsPage.ts";
import { publishedKeepSeconds, publishedTag } from "./publishedData.ts";
import { dataTag } from "./sharedOutlook.ts";

/*
 * The league summary entries (src/lib/leagueSummary.ts, issue #238): what a card is, how fresh its entry is kept, and
 * that the home page's cards are the same whether they come from the entry or from the full reads.
 */

const pl = getLeagueByCode("PL")!;
const arsenal: Team = { id: 359, name: "Arsenal", shortName: "Arsenal", tla: "ARS", crest: "https://a.espncdn.com/i/teamlogos/soccer/500/359.png", slug: "arsenal", page: "/premier-league/team/arsenal" };
const chelsea: Team = { id: 363, name: "Chelsea", shortName: "Chelsea", tla: "CHE", slug: "chelsea", page: "/premier-league/team/chelsea" };
const report = (rows: { teamId: number; title: number }[]): LoadedReport["report"] =>
  ({
    snapshot: { round: 12, date: "2026-11-29" },
    lead: { kind: "title" },
    rows: rows.map((r) => ({ teamId: r.teamId, values: { title: { now: r.title } } })),
  }) as never;
const loaded = (rows: { teamId: number; title: number }[], teams: Team[] = [arsenal, chelsea]): LoadedReport => ({ league: pl, report: report(rows), teams: new Map(teams.map((t) => [t.id, t])) }) as never;

describe("a league's odds card entry", () => {
  it("the leader of the race the report follows, with their chance, the round and its day (as the full read's card)", () => {
    const l = loaded([{ teamId: 363, title: 0.2 }, { teamId: 359, title: 0.71 }]);
    const entry = oddsCardEntry(l)!;
    assert.deepEqual(entry, { round: 12, date: "2026-11-29", category: { kind: "title" }, team: arsenal, chance: 0.71 });
    const full = oddsCard({ league: pl, report: l.report, teams: l.teams })!;
    assert.deepEqual({ league: pl, ...entry }, full);
  });

  it("no leader, no chance or a leader whose club isn't known: no card", () => {
    assert.equal(oddsCardEntry(loaded([])), undefined);
    assert.equal(oddsCardEntry(loaded([{ teamId: 999, title: 0.9 }])), undefined);
  });

  it("survives the data cache's JSON (a club without a crest, no undefined keys)", () => {
    const entry = oddsCardEntry(loaded([{ teamId: 363, title: 0.9 }]))!;
    assert.deepEqual(JSON.parse(JSON.stringify(entry)), entry);
  });
});

describe("how an entry is kept fresh", () => {
  const env = { VERCEL_ENV: "production", REVALIDATE_TOKEN: "x" };

  it("tagged with the league's data and its snapshots, so the refresh job and a new publication expire it", () => {
    const { tags } = oddsCardSummary(pl, pl, "2026-11-29T10:00:00Z", env);
    assert.deepEqual(tags, [dataTag("PL"), publishedTag("snapshots", "PL")]);
  });

  it("kept no longer than the data or the snapshots it summarises", () => {
    for (const e of [env, {}]) assert.equal(oddsCardSummary(pl, pl, "", e).seconds, Math.min(leagueDataKeepSeconds(e), publishedKeepSeconds(e)));
  });

  it("keyed by its version, the league, its config, the scope and the snapshots file this deployment carries", () => {
    const a = oddsCardSummary(pl, pl, "2026-11-29T10:00:00Z", env).key;
    assert.deepEqual(a.slice(0, 3), ["league-summary", "odds-card", `v${SUMMARY_VERSION}`]);
    assert.ok(a.includes("PL") && a.includes("production") && a.includes("2026-11-29T10:00:00Z"));
    assert.notDeepEqual(a, oddsCardSummary(pl, pl, "2026-12-06T10:00:00Z", env).key, "a newer bundled file: another entry");
    assert.notDeepEqual(a, oddsCardSummary(getLeagueByCode("PD")!, getLeagueByCode("PD"), "2026-11-29T10:00:00Z", env).key);
    assert.notDeepEqual(a, oddsCardSummary(pl, { ...pl, teams: 18 }, "2026-11-29T10:00:00Z", env).key, "a changed config: another entry");
    assert.notDeepEqual(a, oddsCardSummary(pl, pl, "2026-11-29T10:00:00Z", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "x" }).key);
  });
});

describe("reading a card outside Next (no data cache: the loader runs on the spot)", () => {
  it("the card from the full read; nothing for a league whose read finds none", async () => {
    const got = await readOddsCard(pl, async () => loaded([{ teamId: 359, title: 0.7 }]));
    assert.equal(got?.team.id, 359);
    assert.equal(await readOddsCard(pl, async () => undefined), undefined);
    assert.equal(await readOddsCard(pl, async () => loaded([{ teamId: 359, title: 0.7 }], [])), undefined, "no clubs: nothing to keep");
  });

  it("a read that fails is an error for the caller (the home page leaves that league's card out), never a card", async () => {
    await assert.rejects(readOddsCard(pl, async () => Promise.reject(new Error("ESPN down"))), /ESPN down/);
  });
});

describe("the home page's cards", () => {
  it("eight leagues' cards, the home page's leagues first, a league that fails or has none left out", async () => {
    const wanted = reportLeagues();
    const read = async (league: (typeof wanted)[number]) => {
      if (league.code === wanted[1]!.code) throw new Error("down");
      if (league.code === wanted[2]!.code) return undefined;
      return { round: 3, date: "2026-11-29", category: { kind: "title" } as never, team: arsenal, chance: 0.5 };
    };
    const cards = await loadOddsCards(8, read);
    assert.equal(cards.length, 8);
    assert.equal(cards[0]!.league.code, wanted[0]!.code);
    assert.ok(!cards.some((c) => c.league.code === wanted[1]!.code || c.league.code === wanted[2]!.code));
    assert.deepEqual(cards.map((c) => c.league.code), wanted.filter((l) => l.code !== wanted[1]!.code && l.code !== wanted[2]!.code).slice(0, 8).map((l) => l.code));
  });
});
