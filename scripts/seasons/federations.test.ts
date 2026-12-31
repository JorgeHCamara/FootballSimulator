import { readFileSync } from "node:fs";
import { updateSeason } from "./update.ts";
import { pernambucano, baiano, cearense, goiano, paranaense } from "./stateFeeds.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { getLeagueByCode } from "../../src/config/leagues.ts";
import { publishedSchedule } from "../../src/lib/fixtureRegistry.ts";
import { alagoano, catarinense, federationFacts, federationImporter } from "./federations.ts";
import type { DrawImport } from "./importers.ts";

test("FCF distinguishes the title draw, penalties and a separate third-place tie", () => {
  const game = '<div class="fcf-jogo-card fcf-jogo--realizado">' +
    '<span class="fcf-jogo-numero">Jogo 46</span><span>Dom, 21/02/2027 – 18:00</span>' +
    '<span class="fcf-time-nome">BARRA</span><span class="fcf-gol">1</span>' +
    '<span class="fcf-gol">1</span><span class="fcf-placar-pen">(4×3 pen)</span>' +
    '<span class="fcf-time-nome">AVAÍ</span></div>';
  const semi = 'data-fase-nome="SEMIFINAIS" data-rodada-nome="SEMIFINAL"' + game;
  const matches = catarinense(semi + ' data-fase-nome="TERCEIRO LUGAR" data-rodada-nome="FINAL"' + game);
  assert.equal(matches.length, 1);
  assert.equal(matches[0]!.phase, "semiFinals");
  assert.deepEqual(matches[0]!.fact, { id: 550000046, status: "finished", utcDate: "2027-02-21T21:00Z",
    score: { home: 1, away: 1 }, penalties: { home: 4, away: 3 } });
  assert.throws(() => catarinense(semi.replace("AVAÍ", "Unregistered")));
});

test("FAF keeps the same ID across date changes and waits three hours before accepting scores", () => {
  const match = '<h5>1ª Rodada</h5><article class="match-item reveal-card-info">' +
    '<span class="team-name">CRB</span><span class="match-vs font-14">3 X 0</span>' +
    '<span class="team-name">Sporting</span><div>SAB, 09/01/2027 • 16h00 • Rei Pelé</div>' +
    '<a href="/jogo?id=1895&jogo=61344">detalhes do jogo</a></article>';
  const time = Date.parse("2027-01-09T19:00Z");
  const game = alagoano(match, "table", time)[0]!;
  assert.equal(game.fact.status, "live");
  assert.equal(game.fact.score, undefined);
  const completed = alagoano(match, "table", time + 10800000)[0]!;
  assert.deepEqual(completed.fact.score, { home: 3, away: 0 });
  const moved = alagoano(match.replace("09/01", "10/01").replace("3 X 0", "-"), "table")[0]!;
  assert.equal(moved.fact.id, 560061344);
  assert.equal(moved.fact.id, game.fact.id);
  assert.equal(moved.fact.utcDate, "2027-01-10T19:00Z");
  assert.equal(moved.fact.status, "scheduled");
  assert.throws(() => alagoano(match.replace("3 X 0", "TBD"), "table"));
});

for (const code of ["BRSC", "BRAL"] as const) test(code + " requires a complete registered first phase", () => {
  const league = getLeagueByCode(code)!;
  assert.equal(league.espn, undefined);
  assert.ok(federationImporter.supports!(league));
  assert.deepEqual(league.playoff!.rounds.map(r => r.legs), code === "BRSC" ? [1, 2] : [2, 2]);
  assert.equal(league.playoff!.cumulativeSeeding, code === "BRAL");
  const games = [...publishedSchedule(code + ":2027")!.byId.values()].map(g => ({
    ...g, phase: "table" as const, fact: { id: g.id, status: "scheduled" as const, utcDate: g.date + "T20:00Z" },
  }));
  assert.equal(federationFacts(code, games).length, code === "BRSC" ? 45 : 28);
  assert.throws(() => federationFacts(code, games.slice(1)));
  assert.throws(() => federationFacts(code, [...games, games[0]!]));
  assert.throws(() => federationFacts(code, [{ ...games[0]!, awayId: games[0]!.homeId }, ...games.slice(1)]));
  const draw: DrawImport = { registered: [], candidates: [] };
  federationFacts(code, [...games, { ...games[0]!, phase: "semiFinals", fact: { ...games[0]!.fact, id: 555000111 } }], draw);
  assert.equal(draw.candidates[0]?.round, "semiFinals");
});

test("FPF reads full-time scores and rejects unregistered clubs", () => {
  const html = 'data-rodada="1" data-fase-key="primeira-fase"><a href="/103/jogo/2615/" class="zabmcbf-carousel-jogo-link">' +
    'data-datetime="2027-01-03 11:00"<div class="time-nome">SÃO JOSEENSE</div>' +
    '<span class="placar-numero">0 x 0</span><div class="time-nome">CASCAVEL</div></a>';
  const time = Date.parse("2027-01-03T14:00Z");
  assert.equal(paranaense(html, time)[0]!.fact.status, "live");
  assert.deepEqual(paranaense(html, time + 10800000)[0]!.fact.score, { home: 0, away: 0 });
  assert.throws(() => paranaense(html.replace("CASCAVEL", "UNKNOWN")));
});

test("FBF replaces provisional kickoffs without changing identity", () => {
  const html = 'Rodada 9</h4>hora-card-jogo">21/02/2027 00:00<span class="time-confronto">ECB</span>' +
    '<div class="hora-confronto-card"><span style=""> </span><span style=""> </span></div>' +
    '<span class="time-confronto">FLU</span><a href="/jogo/detalhes/12764">';
  const before = baiano(html)[0]!.fact;
  assert.ok(before.kickoffTbd);
  const after = baiano(html.replace("00:00", "16:00"))[0]!.fact;
  assert.equal(after.id, before.id);
  assert.equal(after.utcDate, "2027-02-21T19:00Z");
  assert.equal(after.kickoffTbd, undefined);
});

test("FCF Ceará preserves goalless scores and shootouts", () => {
  const game = { id: 123, homeTeam: { id: 41 }, awayTeam: { id: 40 }, dateTime: "2027-03-04 18:30:00",
    homeScore: 0, awayScore: 0, penaltyShootoutHomeScore: 4, penaltyShootoutAwayScore: 3 };
  const rows = [{ round: { round: "Final" }, games: [game] }];
  const { fact } = cearense(rows, "final", Date.parse("2027-03-06"))[0]!;
  assert.deepEqual(fact.score, { home: 0, away: 0 });
  assert.deepEqual(fact.penalties, { home: 4, away: 3 });
});

test("FGF late fixtures retain the PDF pairing IDs once posted", () => {
  const html = 'title-rodada">7ª Rodada position-relative pr-jogos">31/01 - 16h00' +
    '<img src="escudo_clubes/a" alt="Aparecidense"><img src="escudo_clubes/b" alt="CRAC">' +
    '<span class="text-end"></span><span class="text-start"></span>jogo.php?id=1907&jogo=80000';
  const games = goiano(html);
  assert.equal(games.length, 12);
  assert.equal(games[0]!.fact.id, 609000000);
  assert.equal(games[0]!.fact.utcDate, "2027-01-31T19:00Z");
  assert.equal(games[0]!.fact.kickoffTbd, undefined);
});

test("FPF Turno Frevo rejects outages and reads a completed knockout match", () => {
  assert.throws(() => pernambucano("Jogos indisponíveis no momento."), /Incomplete/);
  const card = 'title-rodada">1ª Rodada<div class="position-relative pr-jogos">' +
    'SAB, 27/02 - 16h30 - Ilha do Retiro<img src="/clubes/20010/escudo.jpg">' +
    '<span class="text-end">2</span><span class="text-start">0</span>' +
    '<img src="/clubes/35768/escudo.jpg"><a href="jogo.php?id=1904&jogo=61182">';
  const game = pernambucano(card, "semiFinals", Date.parse("2027-02-28"))[0]!;
  assert.deepEqual([game.homeId, game.awayId, game.fact.utcDate], [7635, 900000031, "2027-02-27T19:30Z"]);
  assert.deepEqual(game.fact.score, { home: 2, away: 0 });
  assert.throws(() => pernambucano(card.replace("35768", "00000"), "semiFinals"));
});

test("Pernambucano can start from the FPF schedule and retains its last publication on failure", async () => {
  const league = getLeagueByCode("BRPE")!;
  const seed = { season: JSON.parse(readFileSync("src/data/seasons/BRPE/2027.json", "utf8")),
    overrides: JSON.parse(readFileSync("src/data/overrides/BRPE.json", "utf8")) };
  const outage = { name: "FPF", async fetch(): Promise<never> { throw new Error("Unavailable"); } };
  const publish = (now: string, prior?: string) => updateSeason(league, 2027, seed, prior, [outage], Date.parse(now), () => {});
  const initial = await publish("2026-12-30");
  assert.equal(initial.failed, false);
  assert.equal(initial.changed, true);
  await assert.rejects(publish("2027-01-04"), /No validated feed/);
  const later = await publish("2027-01-04", initial.text);
  assert.equal(later.text, initial.text);
  assert.equal(later.changed, false);
  assert.equal(later.failed, true);
});
