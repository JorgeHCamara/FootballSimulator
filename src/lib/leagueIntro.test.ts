import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COMPETITIONS } from "../config/competitions.ts";
import { getLeagueBySlug, type LeagueConfig, type SiteLocale } from "../config/leagues.ts";
import { reallocateZones } from "../engine/berths.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { berthSetup, type BerthHolder } from "./berthHolders.ts";
import { firstSentence, hasIntro, leagueIntro } from "./leagueIntro.ts";
import { LEAGUE_EDITORIAL } from "../data/leagueIntros.ts";

/*
 * A league page's intro (#225): finished, under way and not started, in the three languages, its places read from the
 * zones the table uses (cup berths included), no dashes, and only for a league of one table.
 */
const LANGS: SiteLocale[] = ["en", "pt", "es"];
const league = (slug: string) => getLeagueBySlug(slug) as LeagueConfig;

/** A league of `n` clubs where club 1 beats everyone below it: club k ends on 3 * (n - k) points, three clear of the next. */
function season(n: number, playedRounds: number) {
  const teams: Team[] = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Club ${String.fromCharCode(65 + i)}`, shortName: `C${i + 1}`, tla: `C${String(i + 1).padStart(2, "0")}` }));
  const fixtures: Fixture[] = [];
  let round = 0;
  // Every pair once, the round by the better club's index (enough for these tests).
  for (let a = 1; a <= n; a++) {
    for (let b = a + 1; b <= n; b++) {
      round = ((a + b) % (n - 1)) + 1;
      fixtures.push({ id: fixtures.length + 1, matchday: round, utcDate: `2026-0${(round % 9) + 1}-1${round % 9}T15:00:00Z`, homeId: a, awayId: b, result: round <= playedRounds ? { home: 1, away: 0 } : null });
    }
  }
  return { teams, fixtures };
}

const DASHES = /[–—]/;

describe("league intro (#225)", () => {
  it("a finished season: the champion and margin, the places from the zones, the relegated clubs, in EN/PT/ES", () => {
    const { teams, fixtures } = season(20, 99);
    const pl = league("premier-league");
    const en = leagueIntro({ league: pl, lang: "en", season: "2026/27", teams, fixtures })!;
    assert.match(en, /^(Club A won the Premier League 2026\/27 with 57 points, three points ahead of runners-up Club B|The Premier League 2026\/27 went to Club A on 57 points, three points clear of Club B)\./);
    assert.match(en, /The top four go to the Champions League, and 5th place goes to the Europa League\./);
    assert.match(en, /Club R, Club S and Club T were relegated\.$/);
    const pt = leagueIntro({ league: pl, lang: "pt", season: "2026/27", teams, fixtures })!;
    assert.match(pt, /Club A/);
    assert.match(pt, /vice-campeão Club B/);
    assert.match(pt, /Os quatro primeiros vão à Champions League, e o 5º lugar vai à Europa League\./);
    assert.match(pt, /Club R, Club S e Club T terminam rebaixados\.$/);
    const es = leagueIntro({ league: pl, lang: "es", season: "2026/27", teams, fixtures })!;
    assert.match(es, /subcampeón Club B/);
    assert.match(es, /Los cuatro primeros van a la Champions League, y el 5\.º puesto va a la Europa League\./);
    assert.match(es, /Descienden Club R, Club S y Club T\.$/);
  });

  it("a season under way: the leader and the gap, the games left, the places, who is in the relegation places now", () => {
    const { teams, fixtures } = season(20, 10);
    const left = fixtures.filter((f) => !f.result).length;
    const text = leagueIntro({ league: league("premier-league"), lang: "en", season: "2026/27", teams, fixtures })!;
    assert.match(text, /^(Club A lead the Premier League 2026\/27|The Premier League 2026\/27 has Club A on top) with \d+ points/);
    assert.match(text, new RegExp(`${left} games (still to play|left)`));
    assert.match(text, /in the relegation places/);
    for (const lang of ["pt", "es"] as const) {
      const other = leagueIntro({ league: league("premier-league"), lang, season: "2026/27", teams, fixtures })!;
      assert.match(other, new RegExp(String(left)));
      assert.ok(other.length > 60);
    }
  });

  it("a season not started: its first day and the places' sizes, and nothing made up", () => {
    const { teams, fixtures } = season(20, 0);
    const en = leagueIntro({ league: league("premier-league"), lang: "en", season: "2026/27", teams, fixtures })!;
    assert.match(en, /^(The Premier League 2026\/27 starts on \d+ \w+, with 20 clubs and 190 games|The 2026\/27 Premier League season begins on \d+ \w+: 20 clubs, 190 games)\./);
    assert.match(en, /The bottom three go down\.$/);
    assert.match(leagueIntro({ league: league("premier-league"), lang: "pt", season: "2026/27", teams, fixtures })!, /começa em \d+ de \w+, com 20 clubes e 190 jogos\./);
    assert.match(leagueIntro({ league: league("premier-league"), lang: "es", season: "2026/27", teams, fixtures })!, /empieza el \d+ de \w+, con 20 clubes y 190 partidos\./);
  });

  it("the places come from the zones, never from the copy: change a zone and the sentence follows", () => {
    const { teams, fixtures } = season(20, 99);
    const base = league("premier-league");
    const wide = { ...base, zones: base.zones.filter((z) => z.kind !== "conferenceLeague").map((z) => (z.kind === "championsLeague" ? { ...z, to: 6 } : z.kind === "europaLeague" ? { ...z, from: 7, to: 7 } : z)) };
    assert.match(leagueIntro({ league: wide, lang: "en", season: "2026", teams, fixtures })!, /The top six go to the Champions League, and 7th place goes to the Europa League\./);
    const noRelegation = { ...base, zones: base.zones.filter((z) => z.kind !== "relegation") };
    assert.doesNotMatch(leagueIntro({ league: noRelegation, lang: "en", season: "2026", teams, fixtures })!, /relegated/);
  });

  it("the Brasileirão: the berths pass down, so the top five go straight to the Libertadores and the 6th and 7th to the qualifiers (PT)", () => {
    const { teams, fixtures } = season(20, 99);
    const bsa = league("brasileirao");
    // A cup finalist finishing 3rd and the Libertadores champion 2nd each open a place: a seat in the group stage and one in the qualifiers.
    const holders: BerthHolder[] = [
      { teamId: 3, reason: "cupFinalist" },
      { teamId: 2, reason: "continentalChampion" },
    ];
    const setup = berthSetup(bsa, holders)!;
    const moved = reallocateZones(teams.map((t) => t.id), setup.zones, setup.berths, setup.rules).zones;
    const group = moved.find((z) => z.kind === "libertadores")!;
    const qualifying = moved.find((z) => z.kind === "libertadoresQualifying")!;
    const pt = leagueIntro({ league: bsa, lang: "pt", season: "2026", teams, fixtures, berths: holders })!;
    const words = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito"];
    assert.match(pt, new RegExp(`Os ${words[group.to - group.from + 1]} primeiros vão direto à Libertadores`));
    assert.match(pt, /Os cinco primeiros vão direto à Libertadores, e o 6º e o 7º vão à pré-Libertadores\./);
    // The same in English and Spanish ("go straight to", not "go to straight").
    assert.match(leagueIntro({ league: bsa, lang: "en", season: "2026", teams, fixtures, berths: holders })!, /The top five go straight to the Copa Libertadores, and 6th and 7th places go to the Libertadores qualifiers\./);
    assert.match(leagueIntro({ league: bsa, lang: "es", season: "2026", teams, fixtures, berths: holders })!, /Los cinco primeros van directamente a la Libertadores, y el 6\.º y el 7\.º van a la previa de la Libertadores\./);
    // The sizes are the moved zones', and differ from the league's own (4 and 1): the berths changed them.
    assert.ok(group.to - group.from + 1 > 4 && qualifying.to - qualifying.from + 1 > 1);
    assert.match(pt, /Club Q, Club R, Club S e Club T terminam rebaixados\.$/);
    assert.match(pt, /^O Brasileirão Série A 2026 teve Club A como campeão|^Club A ganhou o Brasileirão Série A 2026/);
    // Without the berths the league's own zones.
    assert.match(leagueIntro({ league: bsa, lang: "pt", season: "2026", teams, fixtures })!, /Os quatro primeiros vão direto à Libertadores/);
  });

  it("one point: Spanish says \"un punto\" (never \"uno punto\"), in the lead and in the gap to safety, and the gaps are in words in every language (#231)", () => {
    // A leads B by one point; F, the last club out of the relegation places, is one point clear of D and C.
    const teams: Team[] = ["A", "B", "C", "D", "E", "F"].map((n, i) => ({ id: i + 1, name: `Club ${n}`, shortName: n, tla: `C0${i + 1}` }));
    const game = (id: number, homeId: number, awayId: number, result: { home: number; away: number } | null): Fixture => ({ id, matchday: id, utcDate: `2026-09-${String(10 + id).padStart(2, "0")}T15:00:00Z`, homeId, awayId, result });
    const fixtures: Fixture[] = [
      game(1, 1, 3, { home: 2, away: 0 }), // A beats C
      game(2, 1, 5, { home: 1, away: 1 }), // A draws E
      game(3, 2, 4, { home: 1, away: 0 }), // B beats D
      game(4, 5, 6, { home: 1, away: 1 }), // E draws F
      game(5, 1, 2, null),
      game(6, 3, 4, null),
    ];
    const base = league("premier-league");
    const small: LeagueConfig = { ...base, zones: [{ kind: "championsLeague", from: 1, to: 1 }, { kind: "relegation", from: 5, to: 6 }] };
    const text = (lang: SiteLocale) => leagueIntro({ league: small, lang, season: "2026", teams, fixtures })!;
    const es = text("es");
    assert.match(es, /un punto más que Club B/, es);
    assert.match(es, /a un punto de la salvación/, es);
    assert.doesNotMatch(es, /\buno\b/, es);
    assert.match(text("en"), /one point (ahead of|clear of) Club B/);
    assert.match(text("en"), /are in the relegation places, one point short of safety\./);
    assert.match(text("pt"), /um ponto a mais que Club B/);
    assert.match(text("pt"), /a um ponto da salvação/);
  });

  it("no dash of any kind as punctuation, in any language or state, for every league that has an intro", () => {
    for (const c of COMPETITIONS) {
      if ("kind" in c && c.kind === "cup") continue;
      const l = c as LeagueConfig;
      if (!hasIntro(l)) continue;
      for (const [rounds, state] of [[99, "finished"], [8, "under way"], [0, "not started"]] as const) {
        const { teams, fixtures } = season(Math.max(l.zones.reduce((m, z) => Math.max(m, z.to), 0) + 2, 12), rounds);
        for (const lang of LANGS) {
          const text = leagueIntro({ league: l, lang, season: "2026", teams, fixtures });
          assert.ok(text, `${l.slug} ${lang} ${state}`);
          assert.doesNotMatch(text!, DASHES, `${l.slug} ${lang} ${state}`);
          const words = text!.split(/\s+/).length;
          assert.ok(words >= 12 && words <= 70, `${l.slug} ${lang} ${state}: ${words} words`);
        }
      }
    }
  });

  it("formats with groups, a split, tournaments, a title play-off, reserve sides or continental play have none", () => {
    const { teams, fixtures } = season(12, 99);
    for (const slug of ["mls", "scottish-premiership", "argentina-primera-division", "liga-mx", "champions-league", "eerste-divisie", "greek-super-league"]) {
      const l = getLeagueBySlug(slug);
      if (!l) continue;
      assert.equal(leagueIntro({ league: l, lang: "en", season: "2026", teams, fixtures }), undefined, slug);
    }
  });

  it("the phrasing varies between leagues and is the same for a league every time; an editorial line is appended", () => {
    const { teams, fixtures } = season(20, 99);
    const texts = new Set(
      ["premier-league", "la-liga", "bundesliga", "serie-a", "ligue-1", "primeira-liga", "eredivisie", "super-lig"].map((slug) => leagueIntro({ league: league(slug), lang: "en", season: "2026", teams, fixtures })!.split(" ")[2]),
    );
    assert.ok(texts.size > 1, "more than one template in use");
    const a = leagueIntro({ league: league("la-liga"), lang: "en", season: "2026", teams, fixtures });
    assert.equal(leagueIntro({ league: league("la-liga"), lang: "en", season: "2026", teams, fixtures }), a);
    assert.match(leagueIntro({ league: league("la-liga"), lang: "es", season: "2026", teams, fixtures, editorial: "  Una frase propia.  " })!, / Una frase propia\.$/);
    // The content file is empty until someone writes into it.
    assert.deepEqual(LEAGUE_EDITORIAL, {});
  });
});

describe("firstSentence (the league page's hero, issue #257)", () => {
  it("the text up to its first sentence's end", () => {
    assert.equal(firstSentence("Arsenal lead the Premier League 2026/27. The top four go to the Champions League."), "Arsenal lead the Premier League 2026/27.");
    assert.equal(firstSentence("¿Quién gana? ¡Simula la temporada!"), "¿Quién gana?");
    assert.equal(firstSentence("Uma frase só."), "Uma frase só.");
  });
  it("not at an abbreviation", () => {
    assert.equal(firstSentence("St. Pauli and F.C. Porto lead. Then the rest."), "St. Pauli and F.C. Porto lead.");
  });
});
