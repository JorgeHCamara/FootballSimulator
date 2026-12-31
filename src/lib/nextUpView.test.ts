import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { getLeagueByCode, type LeagueConfig, type SiteLocale } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { leagueOutlook } from "./clubOutlook.ts";
import { withClubPages } from "./clubs.ts";
import { heroLeagues, type LeagueLoad } from "./homeHub.ts";
import type { LeagueData } from "./leagueData.ts";
import type { LoadedReport } from "./oddsPage.ts";

/*
 * The home page's default "Next up" and "Biggest movers" (homeNextUpView):
 * one league for both, also when the language's featured league has finished
 * its season (issue #389: /pt showed the Premier League's round without its
 * movers). next-intl's server functions need Next's server, so the texts come
 * from the site's own messages through createTranslator.
 */

const messages = Object.fromEntries((["en", "pt", "es"] as const).map((l) => [l, JSON.parse(readFileSync(new URL(`../../messages/${l}.json`, import.meta.url), "utf8"))]));
(globalThis as Record<string, unknown>).__nextUpTranslations = async ({ locale, namespace }: { locale: string; namespace: string }) => createTranslator({ locale, namespace, messages: messages[locale] });
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "next-intl/server"
      ? { url: `data:text/javascript,${encodeURIComponent("export const getTranslations = globalThis.__nextUpTranslations; export const setRequestLocale = () => {};")}`, shortCircuit: true }
      : next(specifier, context),
});
const { homeNextUpView } = await import("./nextUpView.ts");

const LOCALES: readonly SiteLocale[] = ["en", "pt", "es"];
const FILES: Record<string, string> = { PL: "pl-2026-27-md9", PD: "la-liga-2026-27", BSA: "brasileirao-2026" };

function loadOf(league: LeagueConfig): LeagueLoad & { data: LeagueData } {
  const snap = JSON.parse(readFileSync(new URL(`./testdata/${FILES[league.code]}.json`, import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
  const data: LeagueData = { teams: withClubPages(league, snap.teams), fixtures: snap.fixtures, season: "2026", seasonKey: `${league.code}:2026`, seasonYear: 2026, source: "live" };
  return { league, data, outlook: leagueOutlook(league, data, 50)! };
}
const active = new Map(["PL", "PD", "BSA"].map((code) => [code, loadOf(getLeagueByCode(code as "PL")!)]));

/** The league with every game played. */
function finished(load: LeagueLoad & { data: LeagueData }): LeagueLoad {
  const data = { ...load.data, fixtures: load.data.fixtures.map((f) => ({ ...f, result: f.result ?? { home: 1, away: 0 } })) };
  return { league: load.league, data, outlook: leagueOutlook(load.league, data, 50)! };
}

/** Before every game left in the three test seasons. */
const NOW = Math.min(...[...active.values()].flatMap((l) => l.data.fixtures.filter((f) => !f.result).map((f) => Date.parse(f.utcDate)))) - 60_000;

/** A latest report whose first club's title chance went from 28% to 47%; notes each read. */
function reports(reads: string[]) {
  return async (league: LeagueConfig): Promise<LoadedReport> => {
    reads.push(league.code);
    const teams = active.get(league.code)!.data.teams;
    const id = teams[0]!.id;
    const category = { kind: "title", zone: "title" };
    const report = {
      league,
      snapshot: { round: 9, date: "2026-11-01" },
      previous: { round: 8 },
      modelChange: false,
      categories: [category],
      lead: category,
      rows: [{ teamId: id, position: 1, points: 20, played: 9, expectedPosition: 1, values: { title: { teamId: id, before: 0.28, now: 0.47, delta: 19 } } }],
    };
    return { league, report, games: [], teams: new Map(teams.map((t) => [t.id, t])), latest: true, latestRound: 9, seasonOver: false } as unknown as LoadedReport;
  };
}

/** The hero's leagues in a language, the first `over` of them finished. */
const loadsFor = (locale: SiteLocale, over: number) => heroLeagues(locale).map((l, i) => (i < over ? finished(active.get(l.code)!) : active.get(l.code)!));

describe("the home page's default Next up and Biggest movers", () => {
  for (const locale of LOCALES) {
    for (const over of [0, 1, 2]) {
      it(`${locale}, ${over} finished: the first league with a round to come, with its own movers, from one report`, async () => {
        const expected = heroLeagues(locale)[over]!;
        const reads: string[] = [];
        const view = await homeNextUpView(loadsFor(locale, over), locale, NOW, reports(reads));
        assert.equal(view?.slug, expected.slug);
        assert.ok(view.games.length > 0);
        assert.deepEqual(reads, [expected.code], "only the shown league's report is read");
        assert.ok(view.movers);
        assert.ok(view.movers.sub.includes(expected.name), view.movers.sub);
        assert.equal(view.movers.link?.[0], `/${expected.slug}/odds`);
        assert.equal(view.movers.rows.length, 1);
        assert.equal(view.movers.rows[0]![2], "+19");
      });
    }

    it(`${locale}, all finished: nothing, and no report read`, async () => {
      const reads: string[] = [];
      assert.equal(await homeNextUpView(loadsFor(locale, 3), locale, NOW, reports(reads)), undefined);
      assert.deepEqual(reads, []);
    });
  }

  it("skips a league whose data didn't load, and keeps the round when the report doesn't", async () => {
    const [first, ...rest] = loadsFor("pt", 0);
    const view = await homeNextUpView([{ league: first!.league, outlook: null }, ...rest], "pt", NOW, async () => undefined);
    assert.equal(view?.slug, "premier-league");
    assert.equal(view.movers, undefined);
  });
});
