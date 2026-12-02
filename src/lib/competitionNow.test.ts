import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { COMPETITIONS } from "../config/competitions.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { capitalize, competitionGender, cupNow, roundsCount, twoLegRounds, withArticle, cupNowLines, leagueNow, leagueNowLines, nowFaq, relatedCompetitions, type NowFormat } from "./competitionNow.ts";
import type { OddsSnapshot } from "./snapshots.ts";

const messages = (lang: string) => JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"));
const t = (lang = "en") => createTranslator({ locale: lang, messages: messages(lang), namespace: "Now" }) as never as (k: string, v?: Record<string, string | number>) => string;

const pl = getLeagueByCode("PL")!;
const teams: Team[] = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, shortName: `C${i + 1}`, tla: `C${i + 1}` }));
let id = 0;
const game = (matchday: number, homeId: number, awayId: number, result?: [number, number]): Fixture => ({
  id: ++id,
  matchday,
  utcDate: `2026-09-${String(matchday).padStart(2, "0")}T15:00:00Z`,
  homeId,
  awayId,
  result: result ? { home: result[0], away: result[1] } : null,
});
// Club 1 wins twice, club 2 once; matchday 3 to play.
const fixtures = [game(1, 1, 2, [2, 0]), game(1, 3, 4, [1, 1]), game(2, 1, 3, [1, 0]), game(2, 2, 4, [3, 1]), game(3, 1, 4), game(3, 2, 3)];
const ROUND = { en: "Matchday", pt: "Rodada", es: "Jornada" } as const;
const fmt = (lang: keyof typeof ROUND = "en"): NowFormat => ({
  name: (x) => teams.find((tm) => tm.id === x)?.name ?? "",
  ordinal: (n) => `${n}th`,
  percent: (p) => `${Math.round(p * 100)}%`,
  number: (n) => n.toLocaleString(lang),
  // As Simulator.matchday words it in each language.
  matchday: (n) => `${ROUND[lang]} ${n}`,
});
const f = fmt();
const snapshot = {
  round: 2,
  iterations: 10000,
  teams: { "1": { chances: { title: 0.62, relegation: 0 } }, "2": { chances: { title: 0.3, relegation: 0.05 } }, "4": { chances: { title: 0, relegation: 0.4 } } },
} as unknown as OddsSnapshot;
const league = { ...pl, zones: [{ kind: "relegation" as const, from: 4, to: 4 }], groups: undefined, split: undefined };

describe("a league right now", () => {
  const now = leagueNow({ league, teams, fixtures, snapshot })!;

  it("the numbers are the source's: games, the top three and their points, the relegation place, the next round", () => {
    assert.equal(now.played, 4);
    assert.equal(now.total, 6);
    assert.deepEqual(
      now.top!.map((r) => [r.teamId, r.points, r.played]),
      [
        [1, 6, 2],
        [2, 3, 2],
        [3, 1, 2],
      ],
    );
    assert.deepEqual(now.top![0]!.form, ["W", "W"]);
    assert.deepEqual(now.relegationZone, { from: 4, to: 4, teamIds: [4] });
    assert.equal(now.next!.matchday, 3);
    assert.equal(now.next!.games, 2);
    // The games by the sum of their clubs' places (1st v 4th and 2nd v 3rd level: the earlier listed first).
    assert.deepEqual(now.next!.key[0], { homeId: 1, awayId: 4 });
    assert.deepEqual(now.odds!.title, [
      { teamId: 1, chance: 0.62 },
      { teamId: 2, chance: 0.3 },
    ]);
    assert.deepEqual(now.odds!.relegation, [
      { teamId: 4, chance: 0.4 },
      { teamId: 2, chance: 0.05 },
    ]);
  });

  it("its lines say exactly those numbers", () => {
    const lines = leagueNowLines(now, t(), f);
    assert.deepEqual(lines, [
      "Top three: Club 1 (6 pts), Club 2 (3 pts), Club 3 (1 pt).",
      "Club 1's last 2 games: 2 wins, 0 draws, 0 losses.",
      "4 of 6 league games played, 2 left.",
      "Matchday 3: 2 games to play.",
      "Biggest games by league position: Club 1 v Club 4, Club 2 v Club 3.",
      "In the relegation places now (4th to 4th): Club 4.",
      "Title chances after Matchday 2 (10,000 simulated seasons): Club 1 62%, Club 2 30%.",
      "Most at risk of relegation: Club 4 40%, Club 2 5%.",
    ]);
  });

  it("one of a kind, said in the singular, in every language: 1 win, 1 draw, 1 loss; the last game; 1 point", () => {
    const one = { continental: false, played: 3, total: 4, top: [{ teamId: 1, points: 1, played: 1, form: ["D" as const] }, { teamId: 2, points: 1, played: 1, form: [] }, { teamId: 3, points: 1, played: 1, form: [] }] };
    const mixed = { ...one, top: [{ ...one.top[0]!, form: ["W" as const, "D" as const, "L" as const] }, ...one.top.slice(1)] };
    assert.deepEqual(leagueNowLines(mixed, t(), f).slice(0, 2), ["Top three: Club 1 (1 pt), Club 2 (1 pt), Club 3 (1 pt).", "Club 1's last 3 games: 1 win, 1 draw, 1 loss."]);
    assert.equal(leagueNowLines(mixed, t("pt"), fmt("pt"))[1], "Club 1 nos últimos 3 jogos: 1 vitória, 1 empate, 1 derrota.");
    assert.equal(leagueNowLines(mixed, t("es"), fmt("es"))[1], "Club 1 en sus últimos 3 partidos: 1 victoria, 1 empate, 1 derrota.");
    assert.equal(leagueNowLines(one, t(), f)[1], "Club 1's last game: 0 wins, 1 draw, 0 losses.");
    assert.equal(leagueNowLines(one, t("pt"), fmt("pt"))[1], "Club 1 no último jogo: 0 vitórias, 1 empate, 0 derrotas.");
    assert.equal(leagueNowLines(one, t("es"), fmt("es"))[1], "Club 1 en su último partido: 0 victorias, 1 empate, 0 derrotas.");
    // 1 game left.
    assert.equal(leagueNowLines(one, t("pt"), fmt("pt")).find((l) => l.includes("disputados")), "3 de 4 jogos da liga disputados, falta 1.");
  });

  it("a continental competition's games aren't league games; the rounds as the site words them", () => {
    const cont = { ...now, continental: true };
    assert.ok(leagueNowLines(cont, t(), f).includes("4 of 6 games played, 2 left."));
    assert.ok(leagueNowLines(cont, t("pt"), fmt("pt")).includes("4 de 6 jogos disputados, faltam 2."));
    assert.ok(leagueNowLines(cont, t("es"), fmt("es")).includes("4 de 6 partidos jugados, quedan 2."));
    for (const [lang, line] of [["pt", "Rodada 3: 2 jogos a disputar."], ["es", "Jornada 3: 2 partidos por jugar."]] as const) assert.ok(leagueNowLines(now, t(lang), fmt(lang)).includes(line), lang);
  });

  it("lines without their data are left out: no games played, no snapshot, a finished season", () => {
    const fresh = leagueNow({ league, teams, fixtures: fixtures.map((x) => ({ ...x, result: null })) })!;
    assert.equal(fresh.top, undefined);
    assert.equal(fresh.odds, undefined);
    assert.deepEqual(leagueNowLines(fresh, t(), f), ["0 of 6 league games played, 6 left.", "Matchday 1: 2 games to play."]);
    const done = leagueNow({ league, teams, fixtures: fixtures.map((x) => ({ ...x, result: x.result ?? { home: 0, away: 0 } })) })!;
    assert.equal(done.next, undefined);
    assert.equal(leagueNow({ league, teams, fixtures: [] }), undefined);
  });

  it("separate tables: each one's leader, no single top three", () => {
    const mls = { ...league, groups: [{ id: "East" }, { id: "West" }] } as never;
    const now2 = leagueNow({ league: mls, teams, fixtures, groups: [{ id: "East", teamIds: [1, 3] }, { id: "West", teamIds: [2, 4] }] })!;
    assert.equal(now2.top, undefined);
    // Each table counts its own clubs' games: 1 beat 3, 2 beat 4.
    assert.deepEqual(now2.groupLeaders, [
      { group: "East", teamId: 1, points: 3 },
      { group: "West", teamId: 2, points: 3 },
    ]);
  });

  it("the FAQ answers from the same data, in every language", () => {
    for (const lang of ["en", "pt", "es"] as const) {
      const items = nowFaq({ league: now }, { competition: "Premier League", season: "2026/27", g: "f" }, t(lang), fmt(lang), (k) => k);
      assert.equal(items.length, 3, lang);
      assert.ok(items[0]!.a.includes("Club 1") && items[0]!.a.includes("62%"), items[0]!.a);
      assert.ok(items[1]!.a.includes("2") && items[1]!.a.includes("6"), items[1]!.a);
      assert.ok(items[2]!.a.includes("Club 4"), items[2]!.a);
    }
    const en = nowFaq({ league: now }, { competition: "Premier League", season: "2026/27", g: "f" }, t(), f, (k) => k);
    assert.deepEqual(en[0], { q: "Who is favourite to win the Premier League 2026/27?", a: "Club 1, with a 62% title chance after Matchday 2, from 10,000 simulated seasons." });
    assert.deepEqual(en[1], { q: "How many games are left in the Premier League 2026/27?", a: "2 of 6 league games are left; 4 have been played." });
  });

  it("the questions read as sentences: the competition with its article, never after a colon or in brackets", () => {
    const ask = (lang: "en" | "pt" | "es", competition: string, season = "2026") =>
      nowFaq({ league: now, cup: { round: "secondRound", ties: 2, played: 1 } }, { competition, season, g: competitionGender(competition) }, t(lang), fmt(lang), () => "Fase 2").map((i) => i.q);
    assert.deepEqual(ask("pt", "Brasileirão Série A"), [
      "Quem é o favorito para vencer o Brasileirão Série A 2026?",
      "Quantos jogos faltam no Brasileirão Série A 2026?",
      "Quais clubes estão na zona de rebaixamento do Brasileirão Série A?",
      "Em que fase está o Brasileirão Série A?",
    ]);
    assert.deepEqual(ask("es", "Liga BetPlay"), [
      "¿Quién es el favorito para ganar la Liga BetPlay 2026?",
      "¿Cuántos partidos quedan en la Liga BetPlay 2026?",
      "¿Qué clubes están en descenso en la Liga BetPlay?",
      "¿En qué ronda está la Liga BetPlay?",
    ]);
    assert.deepEqual(ask("pt", "Copa do Brasil").slice(0, 2), ["Quem é o favorito para vencer a Copa do Brasil 2026?", "Quantos jogos faltam na Copa do Brasil 2026?"]);
    // A name with its own article (La Liga) takes none more.
    assert.equal(ask("es", "La Liga", "2026/27")[1], "¿Cuántos partidos quedan en La Liga 2026/27?");
    assert.equal(ask("en", "La Liga", "2026/27")[0], "Who is favourite to win La Liga 2026/27?");
    for (const lang of ["en", "pt", "es"] as const)
      for (const q of [...ask(lang, "Brasileirão Série A"), ...ask(lang, "Liga BetPlay"), ...ask(lang, "Copa do Brasil")]) assert.doesNotMatch(q, /: (Brasileirão|Liga|Copa)|\((Brasileirão|Liga|Copa)/, q);
  });
});

describe("a cup right now", () => {
  const fa = CUPS.find((c) => c.code === "FAC")!;
  const tie = (round: string, played: boolean) => ({ round, homeId: 1, awayId: 2, legs: [{ ...game(1, 1, 2, played ? [1, 0] : undefined) }] });

  it("its latest drawn round, the ties decided, the next round not yet drawn", () => {
    const now = cupNow(fa, [tie("firstRound", true), tie("secondRound", true), tie("secondRound", false)] as never)!;
    assert.deepEqual(now, { round: "secondRound", ties: 2, played: 1, next: { round: "thirdRound", drawn: false } });
    assert.deepEqual(cupNowLines(now, t(), (k) => (k === "secondRound" ? "Second Round" : "Third Round")), ["Second Round: 1 of 2 ties decided.", "Next: the Third Round, not drawn yet."]);
    assert.equal(cupNow(fa, []), undefined);
  });
});

describe("related competitions, from the config", () => {
  it("the Premier League: England's other leagues and cups, and the European competitions its places lead to", () => {
    const r = relatedCompetitions(getLeagueByCode("PL")! as never, COMPETITIONS as never) as { country: { code: string }[]; continental: { code: string }[]; feeders: unknown[] };
    for (const code of ["ELC", "FAC", "EFC"]) assert.ok(r.country.some((c) => c.code === code), code);
    assert.deepEqual(r.continental.map((c) => c.code).sort(), ["UCL", "UECL", "UEL"]);
    assert.deepEqual(r.feeders, []);
  });
  it("the Libertadores: the leagues whose places lead to it, no country list", () => {
    const r = relatedCompetitions(getLeagueByCode("LIB")! as never, COMPETITIONS as never) as { country: unknown[]; feeders: { code: string }[] };
    assert.deepEqual(r.country, []);
    assert.ok(r.feeders.some((c) => c.code === "BSA"));
  });
});

describe("a cup's model paragraph and the key games, as sentences", () => {
  const model = (lang: "en" | "pt" | "es", rounds: string[], venue: string) => {
    const tr = t(lang);
    const names = rounds.map((r) => withArticle(r.toLowerCase(), lang));
    const list = capitalize(new Intl.ListFormat(lang, { type: "conjunction" }).format(names));
    return tr("modelCup", { competition: "Copa do Brasil", g: "f", rounds: 9, twoLegs: tr("modelTwoLegs", { rounds: list, count: roundsCount(rounds.map((r) => r.toLowerCase())) }), venue: tr("modelVenue", { venue }) });
  };
  it("Portuguese: the rounds, then which have two legs, then the final's ground, each a sentence", () => {
    assert.equal(
      model("pt", ["Quinta fase", "Oitavas de final", "Quartas de final", "Semifinais"], "Mané Garrincha"),
      "O FootSimu joga o resto da Copa do Brasil fase a fase a partir do sorteio real. São 9 fases ao todo. A quinta fase, as oitavas de final, as quartas de final e as semifinais têm jogos de ida e volta. A final é no estádio Mané Garrincha. Os clubes são avaliados pelos resultados na sua própria liga, ajustados pela força dessa liga.",
    );
  });
  it("Spanish and English: the same three sentences, one two-legged round said in the singular", () => {
    assert.match(model("es", ["Eliminatoria previa", "Semifinales"], "La Cartuja"), / Son 9 rondas en total\. La eliminatoria previa y las semifinales se juegan a ida y vuelta\. La final es en el estadio La Cartuja\. /);
    // One round, its verb agreeing with its name: plural (los octavos, the semi-finals), or singular (the final).
    assert.match(model("es", ["Octavos de final"], "La Cartuja"), / Los octavos de final se juegan a ida y vuelta\./);
    assert.match(model("en", ["Semi-finals"], "Wembley"), / There are 9 rounds in all\. The semi-finals are played over two legs\. The final is at Wembley\. /);
    assert.match(model("pt", ["Final"], "Maracanã"), / A final tem jogos de ida e volta\./);
  });
  it("the key games line in every language", () => {
    const now = { continental: false, played: 1, total: 2, next: { matchday: 2, games: 1, key: [{ homeId: 1, awayId: 2 }] } };
    assert.ok(leagueNowLines(now, t(), f).includes("Biggest games by league position: Club 1 v Club 2."));
    assert.ok(leagueNowLines(now, t("pt"), fmt("pt")).includes("Jogos de maior destaque pela classificação: Club 1 x Club 2."));
    assert.ok(leagueNowLines(now, t("es"), fmt("es")).includes("Los partidos más destacados según la clasificación: Club 1 vs Club 2."));
  });
});

describe("the cup paragraph's two-legged rounds, as the component builds them (config, round names, twoLegRounds)", () => {
  const sentence = (code: string, lang: "en" | "pt" | "es") => {
    const cup = CUPS.find((c) => c.code === code)!;
    const names = messages(lang).Cup.round as Record<string, string>;
    const legs = twoLegRounds(cup.rounds.filter((r) => r.legs === 2).map((r) => names[r.key]!), lang)!;
    return t(lang)("modelTwoLegs", legs).trim();
  };
  it("the EFL Cup's one two-legged round, plural, agrees in every language", () => {
    assert.equal(sentence("EFC", "en"), "The semi-finals are played over two legs.");
    assert.equal(sentence("EFC", "pt"), "As semifinais têm jogos de ida e volta.");
    assert.equal(sentence("EFC", "es"), "Las semifinales se juegan a ida y vuelta.");
  });
  it("the Coppa Italia (its semi-finals two-legged too) reads the same way", () => {
    assert.equal(sentence("CIT", "en"), "The semi-finals are played over two legs.");
  });
  it("none two-legged: no clause", () => assert.equal(twoLegRounds([], "en"), undefined));
});
