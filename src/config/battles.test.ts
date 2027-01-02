import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { localCrest } from "../lib/crestImage.ts";
import { COUNTRY_NAMES } from "./pollList.ts";
import { BATTLES, CLUB_BATTLES, PLAYER_BATTLES, battleArtwork, battleRound, battleShares, battleSides, battleWeek, featuredBattle, weekDeadline } from "./battles.ts";

test("weekly ballots have unique links, local artwork and translated categories and questions", () => {
  assert.equal(CLUB_BATTLES.length, 10);
  const ids = BATTLES.map(b => b.id).sort();
  assert.equal(new Set(ids).size, ids.length);
  for (const battle of BATTLES) {
    const [a, b] = battleSides(battle);
    assert.notEqual(a.id, b.id);
    const art = battleArtwork(battle);
    assert.ok(existsSync(new URL("../../public" + art, import.meta.url)), art);
    if (battle.kind === "players") {
      assert.ok(existsSync(new URL("../../public" + battle.mobileArtwork, import.meta.url)), battle.mobileArtwork);
      continue;
    }
    const card = battleArtwork(battle, "small");
    assert.ok(existsSync(new URL("../../public" + card, import.meta.url)), card);
    for (const { id } of battle.clubs) {
      const path = localCrest(String(id), 160);
      assert.ok(path && existsSync(new URL("../../public" + path, import.meta.url)), String(id));
      assert.ok(existsSync(new URL(`../assets/card-badges/${id}.png`, import.meta.url)), `Missing share badge for ${id}`);
    }
  }
  for (const locale of ["en", "pt", "es"]) {
    const { Battles, Countries } = JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
    assert.deepEqual(Object.keys(Battles.names).sort(), CLUB_BATTLES.map(b => b.id).sort());
    assert.deepEqual(Object.keys(Battles.questions).sort(), ids);
    for (const nation of Object.values(COUNTRY_NAMES)) assert.ok(Countries[nation], nation);
    for (const { id } of PLAYER_BATTLES) {
      assert.equal(Battles.questions[id].split(Battles.emphasis[id]).length, 2);
    }
  }
});

test("the legends launch extends only the current round and keeps its original opening and ID", () => {
  const sevenDays = 7 * 86400000;
  const launch = weekDeadline(4) - 3 * 3600000;
  const deadline = launch + sevenDays;
  const current = { week: 4, opened: weekDeadline(3), deadline };
  assert.deepEqual(battleRound(launch, launch), current);
  assert.deepEqual(battleRound(launch, weekDeadline(4)), current);
  assert.deepEqual(battleRound(launch, deadline - 1), current);
  assert.deepEqual(battleRound(launch, deadline), { week: 5, opened: deadline, deadline: deadline + sevenDays });
  assert.equal(battleRound(launch, deadline + 5 * sevenDays).week, 10);
});

test("original UTC round keys and weekly spotlight order stay stable", () => {
  const rollover = Date.UTC(2027, 0, 4);
  assert.equal(weekDeadline(0), rollover);
  assert.equal(battleWeek(rollover - 1), 0);
  assert.equal(battleWeek(rollover), 1);
  assert.equal(featuredBattle(0, "players").id, "ronaldinho-vs-ronaldo");
  assert.equal(featuredBattle(1, "players").id, "beckenbauer-vs-matthaus");
  assert.deepEqual(PLAYER_BATTLES[1]!.captainYears, [1974, 1990]);
  assert.equal(featuredBattle(0, "clubs").id, "el-clasico");
  for (const section of ["players", "clubs"] as const) {
    const rotation = section === "players" ? PLAYER_BATTLES : CLUB_BATTLES;
    assert.deepEqual(rotation.map((_, week) => featuredBattle(week, section)), rotation);
    assert.equal(featuredBattle(rotation.length, section), rotation[0]);
    assert.equal(featuredBattle(-1, section), rotation.at(-1));
  }
});

test("Spain follows Germany in the player rotation with the original Xavi and Iniesta ballot IDs", () => {
  const spain = PLAYER_BATTLES[2]!;
  assert.equal(spain.id, "xavi-vs-iniesta");
  assert.equal(spain.country, "es");
  assert.equal(spain.nation, "Spain");
  assert.deepEqual(spain.players.map(({ id, name }) => [id, name]), [[8, "Xavi"], [6, "Iniesta"]]);
  assert.equal(featuredBattle(2, "players"), spain);
});

test("percentages on the score and share card are complementary even at rounding boundaries", () => {
  const match = PLAYER_BATTLES[0]!;
  for (const [votes, total] of [[0, 1], [1, 1], [1, 2], [1, 16], [12765, 24817]] as const) {
    const [left, right] = battleShares(match, { total, counts: { [match.players[0].id]: votes } });
    assert.equal(left + right, 1);
    assert.ok(Math.abs(left - votes / total) <= 0.000501);
  }
});
