import assert from "node:assert/strict";
import { test } from "node:test";
import { balanceSeeds, checkTitleBalance, concentration } from "./title-balance.ts";

test("title share counts every championship and separates interrupted runs", () => {
  assert.deepEqual(concentration([1, 1, 2, 1, 1, 1]), { share: 100 * 5 / 6, winners: 2, longest: 3 });
  assert.deepEqual(concentration(Array(50).fill(2)), { share: 100, winners: 1, longest: 50 });
});

test("the offline My World check requires both Argentine titles and flags excessive dynasties", () => {
  const titles = Array.from({ length: 50 }, (_, i) => i < 10 ? 0 : i % 3 === 0 ? 0 : i % 10 + 1);
  const histories = balanceSeeds.flatMap(() => [titles, titles, titles, titles, titles, [...titles, ...titles]]);
  checkTitleBalance("My World", histories);
  const incomplete = histories.slice();
  incomplete[5] = titles;
  assert.throws(() => checkTitleBalance("My World", incomplete), assert.AssertionError);
  const streak = histories.map((ids, i) => i % 6 === 0 ? [...Array(20).fill(0), ...ids.slice(20)] : ids);
  assert.throws(() => checkTitleBalance("My World", streak), /20 consecutive titles/);
});
