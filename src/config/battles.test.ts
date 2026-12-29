import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { localCrest } from "../lib/crestImage.ts";
import { BATTLES, battleShares, battleWeek, featuredBattle, weekDeadline } from "./battles.ts";

test("all ten weekly ballots have unique links, local crests and translated copy", () => {
  assert.equal(BATTLES.length, 10);
  const ids = BATTLES.map(b => b.id).sort();
  assert.equal(new Set(ids).size, 10);
  for (const { clubs } of BATTLES) {
    assert.notEqual(clubs[0].id, clubs[1].id);
    for (const { id } of clubs) {
      const path = localCrest(String(id), 160);
      assert.ok(path && existsSync(new URL("../../public" + path, import.meta.url)), String(id));
    }
  }
  for (const locale of ["en", "pt", "es"]) {
    const { Battles } = JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
    assert.deepEqual(Object.keys(Battles.names).sort(), ids);
    assert.deepEqual(Object.keys(Battles.questions).sort(), ids);
  }
});

test("weekly featured rotation and round keys roll over at the same UTC boundary", () => {
  const rollover = Date.UTC(2027, 0, 4);
  assert.equal(weekDeadline(0), rollover);
  assert.equal(battleWeek(rollover - 1), 0);
  assert.equal(battleWeek(rollover), 1);
  assert.equal(featuredBattle(0).id, "el-clasico");
  assert.deepEqual(BATTLES.map((_, i) => featuredBattle(i)), BATTLES);
  assert.equal(featuredBattle(BATTLES.length), featuredBattle(0));
});

test("percentages on the score and share card are complementary even at rounding boundaries", () => {
  const match = BATTLES[0]!;
  for (const [votes, total] of [[0, 1], [1, 1], [1, 2], [1, 16], [12765, 24817]] as const) {
    const [left, right] = battleShares(match, { total, counts: { [match.clubs[0].id]: votes } });
    assert.equal(left + right, 1);
    assert.ok(Math.abs(left - votes / total) <= 0.000501);
  }
});
