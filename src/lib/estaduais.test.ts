import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createTranslator } from "next-intl";
import { LEAGUES } from "../config/leagues.ts";
import { runMonteCarlo } from "../engine/montecarlo.ts";
import { outlookSetup } from "./clubOutlook.ts";
import { buildBracket, tieOutcome } from "../engine/playoffs.ts";
import { computeStandings } from "../engine/standings.ts";
import type { ResultMap } from "../engine/types.ts";
import { stateSeed } from "./stateSeed.ts";

import { statePublication } from "./statePublication.ts";
import { clientLeague } from "./clientConfig.ts";
import { hasClubPages } from "./clubs.ts";
import { shareCardSupported } from "./splitSetup.ts";

const states = LEAGUES.filter(l => l.estadual);
const read = (path: string) => JSON.parse(readFileSync("src/data/" + path + ".json", "utf8"));

test("state playoff headings and winner messages use masculine articles", () => {
  for (const locale of ["pt", "es", "en"]) {
    const messages = JSON.parse(readFileSync("messages/" + locale + ".json", "utf8"));
    const t = createTranslator({ locale, messages, namespace: "Simulator" });
    for (const league of states) {
      const title = league.playoff!.title!;
      const heading = { title, year: "2027" };
      const result = { title, winner: "ABC" };
      assert.equal(t("stateChampionTitle", heading), locale === "pt" ? "Campeão do " + title + " 2027"
        : locale === "es" ? "Campeón del " + title + " 2027" : t("championTitle", heading));
      assert.equal(t("statePlayoffChampion", result), locale === "pt" ? "ABC é campeão do " + title + "!"
        : locale === "es" ? "¡ABC gana el " + title + "!" : t("playoffChampion", result));
    }
  }
});

test("2027 state selection preserves independent seasons and club identities", () => {
  assert.equal(states.length, 11);
  assert.equal(new Set(states.map(l => stateSeed(l).seasonKey)).size, 11);
});

for (const league of states) test(league.code + " plays from the official schedule through the title", () => {
  const seed = read("seasons/" + league.code + "/2027");
  const overrides = read("overrides/" + league.code);
  const data = stateSeed(league);
  const { teams, fixtures, groups } = data;
  const browser = (season: unknown) => statePublication(clientLeague(league), data, JSON.stringify({ season, overrides }));
  assert.equal(hasClubPages(league), false);
  assert.equal(shareCardSupported(league), false);
  assert.deepEqual(browser(seed), data);
  assert.throws(() => browser({ ...seed, code: "PL" }));
  assert.throws(() => browser({ ...seed, fixtures: seed.fixtures.slice(1) }));
  assert.equal(data.seasonKey, league.code + ":2027");
  assert.equal(teams.length, league.teams);
  for (const team of teams) assert.ok(team.crest?.startsWith("/badges/"), team.name);
  assert.equal(fixtures.length, league.teams * league.gamesPerTeam! / 2);
  const setup = outlookSetup(league, data)!;
  const simulated = runMonteCarlo({ ...setup.input, iterations: 40, seed: 2027 });
  assert.equal(Object.values(simulated.playoffWins!).reduce((a, b) => a + b, 0), 40);
  const results: ResultMap = {};
  for (const team of teams) {
    const games = fixtures.filter(f => [f.homeId, f.awayId].includes(team.id));
    assert.equal(games.length, league.gamesPerTeam);
    assert.equal(new Set(games.map(g => g.matchday)).size, league.gamesPerTeam);
    const opponents = games.map(g => g.homeId === team.id ? g.awayId : g.homeId);
    assert.equal(new Set(opponents).size, games.length);
    if (groups) {
      const own = groups.find(g => g.teamIds.includes(team.id))!;
      assert.equal(own.teamIds.length, 6);
      assert.ok(opponents.every(id => !own.teamIds.includes(id)));
    }
  }
  for (const f of fixtures) results[f.id] = { home: f.homeId % 4, away: f.awayId % 3 };
  const rows = computeStandings(teams, fixtures, results, { tiebreakers: league.tiebreakers });
  const tables = groups?.map(g => rows.filter(row => g.teamIds.includes(row.teamId))
    .map((row, i) => ({ ...row, position: i + 1 })));
  const bracket = () => buildBracket(rows, league.playoff!, results, {
    seasonComplete: true, afterMatchday: league.gamesPerTeam!, afterDate: fixtures.at(-1)!.utcDate, groups: tables,
  });
  const opening = bracket()[0]!;
  assert.deepEqual(new Set(opening.flatMap(t => [t.higher.teamId, t.lower.teamId])),
    new Set((tables?.flatMap(t => t.slice(0, 4)) ?? rows.slice(league.code === "BRPE" ? 2 : 0, league.code === "BRPE" ? 6 : opening.length * 2)).map(row => row.teamId)));
  const draw: { id: number; round: string; homeId: number; awayId: number; matchday: number }[] = [];
  for (const f of seed.fixtures) {
    delete f.kickoffTbd;
    Object.assign(f, { status: "finished", score: results[f.id] });
  }
  for (const [i, count] of [league.code === "BRPE" ? 2 : 4, 2, 1].slice(-league.playoff!.rounds.length).entries()) {
    const ties = bracket()[i]!;
    assert.equal(ties.length, count);
    for (const tie of ties) {
      assert.equal(tie.legs.length, tie.config.legs);
      for (const [j, leg] of tie.legs.entries()) {
        const id = 410000000 + draw.length;
        draw.push({ id, round: tie.config.key, homeId: leg.homeId, awayId: leg.awayId, matchday: j + 1 });
        const score = { home: j + 1, away: 0 };
        results[leg.id] = score;
        seed.fixtures.push({ id, utcDate: leg.utcDate, status: "finished", score });
      }
      assert.ok(tieOutcome(tie, results)?.winner);
    }
  }
  const raw = { ...seed, draw };
  assert.equal(stateSeed(league, { season: raw, overrides }).postseason?.length, draw.length);
  assert.deepEqual(browser(raw), stateSeed(league, { season: raw, overrides }));
  draw[0]!.homeId = rows.at(-1)!.teamId;
  assert.throws(() => browser(raw));
  assert.throws(() => stateSeed(league, { season: raw, overrides }));
});
