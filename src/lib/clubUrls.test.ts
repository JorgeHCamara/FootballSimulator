import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { LEAGUES, getLeagueByCode } from "../config/leagues.ts";
import urls from "../data/registry/clubUrls.json" with { type: "json" };
import providers from "../data/registry/providerIds.json" with { type: "json" };
import serieC from "../data/registry/serieC.json" with { type: "json" };
import { clubRedirects } from "./clubRedirects.ts";
import { clubById, footballDataTeams, registryId, rosterTeams } from "./clubRegistry.ts";
import { leagueClubPages } from "./leagueData.ts";
import { providerIndex, resolveClubId } from "./providerIds.ts";
import { leagueClubs } from "./siteSearchIndex.ts";
import { matchPath, matchSlug } from "./matchSlug.ts";
import { alternates } from "./site.ts";
import { configFingerprint } from "./dataCacheKey.ts";

const pl = getLeagueByCode("PL")!;
const club = (id: number, name: string) => ({ id, name, shortName: name, tla: "ABC" });

test("2026 domestic paths and search destinations match the pre-migration UAT baseline", () => {
  const paths: [string, number, string][] = [];
  for (const league of LEAGUES.filter(l => !l.continental && !l.estadual)) {
    const teams = rosterTeams(league.code, 2026);
    const pages = leagueClubPages(league, { source: "live", teams, provider: league.firstParty ? "first-party" : "espn" });
    assert.deepEqual(pages, leagueClubs(league, false));
    for (const team of pages) paths.push([league.code, registryId(league.code, team.id), team.page!]);
  }
  assert.equal(paths.length, 702);
  assert.equal(new Set(paths.map(p => p[2])).size, paths.length);
  assert.equal(new Set(urls.map(t => t.id)).size, urls.length);
  for (const row of urls) assert.ok(clubById(row.id));
  // SHA-256 of [league code, canonical ID, original path] sorted by ID at 1e61b27.
  const json = JSON.stringify(paths.sort((a, b) => a[1] - b[1]));
  assert.equal(createHash("sha256").update(json).digest("hex"), "494903ca72febd75a1bc9f5e57f4c297b2ae8e80f1fb7aa8ae9d8bdc59fbe111");
});

test("renames, new entrants and a move between divisions preserve frozen slugs", () => {
  const teams = [club(999999, "Arsenal"), club(359, "Renamed"), club(363, "Other name")];
  const pages = leagueClubPages(pl, { source: "live", provider: "espn", teams });
  assert.deepEqual(pages.map(t => t.slug), ["arsenal-999999", "arsenal", "chelsea"]);
  const match = matchSlug(pl, { id: 44, homeId: 359, awayId: 363, matchday: 1, utcDate: "2026-08-15T23:30:00Z", result: null }, pages[1], pages[2]);
  for (const locale of ["en", "pt", "es"]) {
    assert.equal(alternates(locale, pages[1]!.page!).canonical, `/${locale}/premier-league/team/arsenal`);
    assert.equal(alternates(locale, matchPath(pl, match!)).canonical, `/${locale}/premier-league/match/arsenal-vs-chelsea-2026-08-16`);
  }
  const promoted = leagueClubPages(getLeagueByCode("BSA")!, { source: "live", teams: [club(9303, "New name")] });
  assert.equal(promoted[0]!.page, "/brasileirao/team/maranhao");
  assert.equal(leagueClubPages(pl, { source: "sample", teams })[1]!.slug, "renamed");
  assert.equal(leagueClubPages(pl, { source: "live", provider: "football-data", teams })[1]!.slug, "renamed");
});

test("historical URLs are explicit, locale-preserving and cannot hijack current URLs", () => {
  const redirects = clubRedirects([{ id: 359, formerPaths: ["/championship/team/former-name"] }]);
  assert.deepEqual(redirects, [{
    source: "/:locale(en|pt|es)/championship/team/former-name",
    destination: "/:locale/premier-league/team/arsenal", permanent: true,
  }]);
  assert.throws(() => clubRedirects([{ id: 359, formerPaths: ["/premier-league/team/chelsea"] }]));
});

test("provider IDs stay in their namespaces, including overlapping league and cup IDs", () => {
  for (const id of providers.espn) assert.ok(clubById(resolveClubId("espn", id)!));
  for (const [raw, id] of Object.entries(serieC)) assert.equal(resolveClubId("cbf", raw), id);
  for (const [raw, id] of Object.entries(providers.footballData)) {
    assert.ok(clubById(id));
    assert.equal(resolveClubId("footballData", raw), id);
  }
  assert.equal(resolveClubId("espn", "20043"), 20043);
  assert.equal(resolveClubId("cbf", 20043), 9303);
  assert.equal(resolveClubId("footballData", 90), 244);
  assert.equal(resolveClubId("espn", 90), 90);
  assert.equal(resolveClubId("footballData", 359), undefined);
  assert.equal(resolveClubId("espn", 900000001), undefined);
  assert.equal(resolveClubId("espn", "3.59e2"), undefined);
  assert.throws(() => providerIndex([[1, 359], ["1", 363]]), /Ambiguous/);
  assert.equal(providerIndex([[359, 359], [999999, 359]]).get(999999), 359);
  const pd = getLeagueByCode("PD")!;
  const teams = footballDataTeams("PD", 2026, [club(90, "Renamed")]);
  const [betis] = leagueClubPages(pd, { source: "live", provider: "football-data", teams });
  assert.equal(betis!.id, 90);
  assert.equal(betis!.page, "/la-liga/team/real-betis");
  assert.notEqual(configFingerprint({}, "PL"), configFingerprint({}, "PD"));
});
