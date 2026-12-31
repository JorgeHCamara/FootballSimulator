import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_SEASON } from "../config/fanLeagues.ts";
import { DAY } from "./fanLeagueState.ts";
import { advance, COUNTRIES, rank, SEASON_DAYS } from "./fanLeagues.ts";
import { MIN_WEEKLY_BONUS, TARGET_REWARDS_START, monday, nextMilestone, pointsToPass, projectedWeeklyBonus, weeklyBonuses, weeklyMinimum, weeklyRanking, weekTable, weekWinner, withWeeklyBonuses } from "./fanWeeks.ts";

test("closed weeks keep the old Top 5 payouts when the rollout week settles", () => {
  const season = structuredClone(INITIAL_SEASON);
  const start = TARGET_REWARDS_START;
  season.startDay = start - 7;
  const ids = season.divisions.BRA[2]!.slice(0, 6);
  const scores = (leader: number) => ({
    points: Object.fromEntries([leader, 16, 13, 12, 10, 8].map((n, i) => [ids[i]!, n])),
    last: Object.fromEntries(ids.map((id, i) => [id, i + 1])),
  });
  season.weeks = { [start - 7]: scores(42), [start]: scores(84) };
  const bonuses = (day: number) => weeklyRanking(weekTable({ season, history: [] }, day), "BRA", 2)
    .slice(0, 6).map(row => row.bonus);
  assert.deepEqual(bonuses(start - 7), [13, 9, 6, 4, 3, 0]);
  assert.deepEqual(bonuses(start), [25, 9, 6, 4, 3, 1]);
  const settled = withWeeklyBonuses(season, undefined, start + 7);
  assert.deepEqual(ids.map(id => settled.bonusPoints?.[id]), [38, 18, 12, 8, 6, 1]);
});

test("leader milestones multiply only first place, rounding once before the earned-points cap", () => {
  for (const [points, expected] of [[19, 10], [20, 13], [29, 13], [30, 15], [39, 15], [40, 20], [60, 20]]) {
    assert.deepEqual(weeklyBonuses([points!, 10, 10, 10, 10], 20), [expected, 7, 5, 3, 2]);
  }
  assert.deepEqual(weeklyBonuses([7, 1, 1, 1], 6), [6, 1, 1, 1, 0]);
  assert.deepEqual(weeklyBonuses([12, 30, 30, 30, 30], 6), [12, 8, 6, 4, 2]);
  assert.equal(weeklyBonuses([30, 11, 10, 9], 20)[0], 16); // 10.5 × 1.5
});

test("next prize uses the future median, exact thresholds and the same cap as settlement", () => {
  const rows = [7, 1, 1, 1].map((points, id) => ({ points, id, target: 6, performance: points * 100 / 6, bonus: 0 }));
  assert.deepEqual(nextMilestone(rows), { gap: 2, percent: 150, bonus: 8 });
  const first = rows[0]!;
  first.points = 9;
  assert.deepEqual(nextMilestone(rows), { gap: 3, percent: 200, bonus: 10 });
  first.points = 12;
  assert.equal(nextMilestone(rows), undefined);
  first.points = 8;
  first.target = 8.5;
  assert.deepEqual(nextMilestone(rows.slice(0, 2)), { gap: 1, percent: 100, bonus: 6 });
  first.points = 9;
  assert.deepEqual(nextMilestone(rows.slice(0, 2)), { gap: 4, percent: 150, bonus: 11 });
  first.points = 0;
  assert.equal(nextMilestone([first]), undefined);
  assert.equal(nextMilestone([]), undefined);
});

test("a UTC week runs from Monday through Sunday, including across year boundaries", () => {
  const first = Date.UTC(2026, 11, 28) / 86400000;
  assert.equal(monday(0), -3);
  assert.equal(monday(first - 1), first - 7);
  for (let i = 0; i < 7; i++) assert.equal(monday(first + i), first);
  assert.equal(monday(first + 7), first + 7);
});

test("only weekly points count, ties use first to reach the total then opening order, and idle divisions have no award", () => {
  const season = structuredClone(INITIAL_SEASON);
  const start = monday(20000);
  season.startDay = start + 2;
  season.divisions.ESP = [[100, 99, 98, 97], [201, 202]];
  season.points = { 100: 99, 201: 15 };
  season.last = { 100: 500, 201: 600 };
  assert.equal(weekWinner(weekTable({ season, history: [] }, start), "ESP", 0), undefined);
  season.weeks = {
    [start]: { points: { 100: 2, 99: 2, 98: 2 }, last: { 100: 500, 99: 300, 98: 300 } },
    [start + 7]: { points: { 97: 1, 202: 9 }, last: { 97: 1000, 202: 1200 } },
  };
  const copy = structuredClone(season);
  const state = { season, history: [] };
  const table = weekTable(state, start);
  assert.deepEqual(rank(table, "ESP", 0), [99, 98, 100, 97]);
  assert.equal(weekWinner(table, "ESP", 0), 99);
  assert.equal(weekWinner(table, "ESP", 1), undefined);
  assert.equal(weekWinner(weekTable(state, start + 7), "ESP", 0), 97);
  assert.equal(weekWinner(weekTable(state, start + 7), "ESP", 1), 202);
  assert.deepEqual(season, copy);
});

test("a split week adds both sides of promotion but counts each club in exactly one division", () => {
  const first = structuredClone(INITIAL_SEASON);
  const start = monday(20000);
  first.startDay = start + 3 - SEASON_DAYS;
  const up = first.divisions.ESP[1][0]!;
  const runnerUp = first.divisions.ESP[1][1]!;
  first.points[up] = 15;
  first.weeks = { [start]: { points: { [up]: 2 }, last: { [up]: 10 } } };
  const second = advance(first);
  assert.equal(second.weeks, undefined);
  second.weeks = { [start]: { points: { [up]: 2, [runnerUp]: 4 }, last: { [up]: 20, [runnerUp]: 25 } } };
  second.points[up] = 2;
  const state = { season: second, history: [first] };
  const table = weekTable(state, start);
  assert.equal(table.points[up], 4);
  assert.equal(table.last[up], 20);
  assert.equal(weekWinner(table, "ESP", 1), up);
  assert.equal(weekWinner(table, "ESP", 0), undefined);
  assert.ok(weekTable(state, start + 7).divisions.ESP[0].includes(up));
  assert.deepEqual(weekTable({ season: advance(second), history: [second, first] }, start), table);
  const truncated = weekTable({ season: advance(second), history: [second] }, start);
  assert.deepEqual(truncated.points, {}, "an incomplete archive cannot certify a different winner");
});

test("projected prizes use the active median and cap each payout at earned points and the preceding prize", () => {
  assert.deepEqual(weeklyBonuses([1000, 70, 40, 20, 10, 0]), [40, 28, 20, 12, 8]);
  assert.deepEqual(weeklyBonuses([10, 9, 3, 20]), [10, 7, 3, 3, 0]);
  assert.deepEqual(weeklyBonuses([9, 8]), [9, 6, 0, 0, 0]);
  assert.deepEqual(weeklyBonuses([5, 2, 1]), [5, 2, 1, 0, 0]);
  assert.deepEqual(weeklyBonuses([1, 10, 7, 9, 13]), [1, 1, 1, 1, 1]);
  assert.deepEqual(weeklyBonuses([50, 2, 60, 60, 30]), [50, 2, 2, 2, 2]);
  assert.deepEqual(weeklyBonuses([]), [0, 0, 0, 0, 0]);
});

test("the minimum rounds up a quarter of typical historical targets and excludes clubs idle for all four weeks", () => {
  const table = weekTable({ season: structuredClone(INITIAL_SEASON), history: [] }, monday(21000));
  table.divisions.ENG = [[1, 2, 3, 4, 5, 6, 7, 8], [9]];
  assert.equal(weeklyMinimum(table, "ENG", 0), 6);
  table.priorPoints = Array.from({ length: 4 }, () => ({ 1: 60, 2: 81, 3: 102, 5: 500, 9: 1000 }));
  table.priorPoints[0]![4] = 1; // This club's raw median is zero, but it was active.
  assert.equal(weeklyMinimum(table, "ENG", 0), 21);
  assert.equal(weeklyMinimum(table, "ENG", 1), 250);
  table.points = { 6: 84, 7: 500, 8: 500 };
  const rows = weeklyRanking(table, "ENG", 0);
  assert.equal(rows.find(r => r.id === 6)!.performance, 400);
  assert.equal(rows.find(r => r.id === 4)!.target, 21);
  assert.equal(rows.find(r => r.id === 1)!.target, 60);
  assert.equal(weeklyMinimum(table, "ENG", 0), 21);
});

test("a smaller club can beat the points leader on its four-week median and all five projections settle at close", () => {
  const start = monday(21000);
  const previous = structuredClone(INITIAL_SEASON);
  previous.startDay = start - SEASON_DAYS;
  const clubs = previous.divisions.ENG[0];
  const totals = (...values: number[]) => Object.fromEntries(values.map((value, i) => [clubs[i]!, value]));
  const points = totals(63, 52, 55, 12, 10, 7);
  const times = (totals: Record<number, number>, when: number) =>
    Object.fromEntries(Object.keys(totals).map(id => [id, when]));
  previous.weeks = {};
  const past = [
    totals(60, 10, 48, 8, 50, 4),
    totals(51, 36, 46, 10, 5, 1),
    totals(49, 34, 48, 8, 5, 4),
    totals(35, 60, 60, 10, 2, 3),
    totals(999, 999, 999, 999, 999, 999),
  ];
  past.forEach((scores, i) => {
    const day = start - (i + 1) * 7;
    previous.weeks![day] = { points: scores, last: times(scores, day * DAY) };
  });
  const season = advance(previous);
  season.points = points;
  season.last = times(points, start * DAY);
  season.weeks = { [start]: { points, last: season.last } };
  const state = { season, history: [previous] };
  const current = weekTable(state, start);
  const rows = weeklyRanking(current, "ENG", 0).slice(0, 7);
  assert.deepEqual(rows.map(r => r.id), [clubs[4], clubs[1], clubs[3], clubs[0], clubs[5], clubs[2], clubs[6]]);
  assert.deepEqual(rows.map(r => r.target), [6, 35, 9, 50, 6, 48, 6]);
  assert.deepEqual(rows.map(r => Math.round(r.performance)), [167, 149, 133, 126, 117, 115, 0]);
  assert.deepEqual(rows.map(r => r.bonus), [10, 7, 5, 3, 2, 1, 0]);
  assert.equal(weekWinner(current, "ENG", 0), clubs[4]);
  assert.equal(pointsToPass(rows[1]!, rows[0]!), 7, "59/35 beats 10/6");
  assert.equal(pointsToPass(rows[5]!, rows[4]!), 2, "56/48 would only tie 7/6");
  assert.equal(projectedWeeklyBonus(rows, rows[5]!, 2), 2);
  assert.equal(withWeeklyBonuses(season, previous, start + 6).bonusPoints, undefined);
  const settled = withWeeklyBonuses(season, previous, start + 7);
  assert.deepEqual(settled.bonusPoints, { ...totals(3, 7, 1), [clubs[3]!]: 5, [clubs[4]!]: 10, [clubs[5]!]: 2 });
  assert.deepEqual(settled.points, totals(66, 59, 56, 17, 20, 9));
});

test("target rewards include all finishers from sixth down, never stack and respect fractional targets", () => {
  const start = monday(21000);
  const season = structuredClone(INITIAL_SEASON);
  season.startDay = start - 14;
  const ids = season.divisions.ENG[0];
  const totals = (...values: number[]) => Object.fromEntries(values.map((value, i) => [ids[i]!, value]));
  const points = totals(16, 15, 14, 13, 12, 8, 6, 8);
  const last = totals(1, 2, 3, 4, 5, 6, 7, 8);
  const eighth = ids[7]!;
  season.weeks = {
    [start - 14]: { points: { [eighth]: 8 }, last: { [eighth]: 1 } },
    [start - 7]: { points: { [eighth]: 9 }, last: { [eighth]: 2 } },
    [start]: { points, last },
  };
  season.points = { ...points, [eighth]: 25 };
  season.roundPoints = { [ids[5]!]: [8], [ids[6]!]: [6] };
  const current = weekTable({ season, history: [] }, start);
  const rows = weeklyRanking(current, "ENG", 0);
  // The median of the eight active scores is 12.5. The leader is capped at 16.
  assert.deepEqual(rows.slice(0, 8).map(r => r.bonus), [16, 9, 6, 4, 3, 1, 1, 0]);
  assert.equal(rows[7]!.target, 8.5);
  assert.equal(projectedWeeklyBonus(rows, rows[7]!, 1), 1);
  assert.equal(projectedWeeklyBonus(rows, rows[7]!, 10), 3);
  const before = withWeeklyBonuses(season, undefined, start + 6);
  const closed = withWeeklyBonuses(season, undefined, start + 7);
  assert.equal(before.points[ids[5]!], 8);
  assert.equal(closed.points[ids[5]!], 9);
  assert.equal(closed.points[ids[6]!], 7);
  assert.equal(closed.points[eighth], before.points[eighth]);
  assert.equal(closed.points[ids[4]!], 15);
  assert.deepEqual(closed.roundPoints, season.roundPoints);
  assert.deepEqual(withWeeklyBonuses(closed, undefined, start + 7), closed);
});

test("targets use the available weeks at launch, count zero weeks and stay fixed until Monday", () => {
  const start = monday(21000);
  const season = structuredClone(INITIAL_SEASON);
  season.startDay = start;
  const id = season.divisions.ENG[0][0]!;
  const score = (points: number) => ({ points: { [id]: points }, last: { [id]: 1 } });
  season.weeks = { [start]: score(10), [start + 7]: score(15), [start + 21]: score(100) };
  const target = (offset: number) => weeklyRanking(weekTable({ season, history: [] }, start + offset), "ENG", 0)[0]!.target;
  assert.equal(target(0), 6);
  assert.equal(target(7), 10);
  assert.equal(target(14), 12.5);
  assert.equal(target(21), 10, "the idle week counts as zero");
  assert.equal(target(28), 12.5);
  assert.equal(target(42), 6, "each week ages out even when the whole division is idle");
  season.startDay = start - 30;
  season.weeklyStart = start;
  assert.equal(target(7), 10, "weeks before tracking launched mid-season are unavailable");
  assert.equal(target(14), 12.5);
  assert.equal(target(21), 10);
});

test("performance ties use time reached and starting order, never club size or displayed percentages", () => {
  const table = weekTable({ season: structuredClone(INITIAL_SEASON), history: [] }, monday(21000));
  table.divisions.ENG[0] = [1, 2, 3, 4, 5, 6];
  table.points = { 1: 50, 2: 9, 3: 6, 4: 10, 5: 10001 };
  table.last = { 1: 4, 2: 2, 3: 1, 4: 1, 5: 9 };
  table.priorPoints = [{ 1: 50, 2: 9, 3: 6, 4: 10, 5: 10000 }];
  const rows = weeklyRanking(table, "ENG", 0);
  assert.deepEqual(rows.map(r => r.id), [5, 3, 4, 2, 1, 6]);
  assert.equal(pointsToPass(rows[5]!, rows[4]!), 7);
  assert.equal(rows[5]!.bonus, 0);
});

test("a promoted club carries the combined split week and never counts prizes toward its next target", () => {
  const start = monday(21000);
  const previous = structuredClone(INITIAL_SEASON);
  previous.startDay = start + 3 - SEASON_DAYS;
  const id = previous.divisions.POR[1][0]!;
  previous.points[id] = 42;
  const score = (points: number) => ({ points: { [id]: points }, last: { [id]: 1 } });
  previous.weeks = { [start - 21]: score(2), [start - 14]: score(10), [start - 7]: score(21), [start]: score(9) };
  const season = advance(previous);
  season.weeks = { [start]: score(6), [start + 7]: score(25) };
  season.points[id] = 31;
  const scored = withWeeklyBonuses(season, previous, start + 8);
  assert.equal(scored.bonusPoints?.[id], 15);
  const current = weekTable({ season: scored, history: [previous] }, start + 7);
  assert.deepEqual(weeklyRanking(current, "POR", 0)[0], { id, points: 25, target: 12.5, performance: 200, bonus: 25 });
});

test("only active clubs receive bonuses in each division, never in the live week or the cup", () => {
  const season = structuredClone(INITIAL_SEASON);
  const start = monday(21000);
  season.startDay = start;
  const week = { points: season.points, last: season.last };
  season.weeks = { [start]: week };
  season.roundPoints = {};
  for (const country of COUNTRIES) {
    for (const division of season.divisions[country]) {
      const [runnerUp, winner] = division;
      for (const id of [runnerUp!, winner!]) {
        season.points[id] = 5;
        season.last[id] = start * DAY + (id === winner ? 1 : 2);
        season.roundPoints[id] = [5];
      }
    }
  }
  const raw = structuredClone(season);
  assert.deepEqual(withWeeklyBonuses(season, undefined, start + 6), raw);
  const awarded = withWeeklyBonuses(season, undefined, start + 7);
  assert.equal(Object.keys(awarded.bonusPoints!).length, 52);
  for (const country of COUNTRIES) {
    for (const division of season.divisions[country]) {
      const [runnerUp, winner] = division;
      assert.equal(awarded.points[winner!], 5 + MIN_WEEKLY_BONUS);
      assert.equal(awarded.points[runnerUp!], 5 + 4);
      assert.equal(awarded.bonusPoints![winner!], MIN_WEEKLY_BONUS);
      assert.equal(awarded.last[winner!], (start + 7) * DAY);
    }
  }
  assert.deepEqual(season, raw);
  assert.deepEqual(awarded.roundPoints, raw.roundPoints);
  assert.deepEqual(awarded.weeks, raw.weeks);
  assert.deepEqual(withWeeklyBonuses(awarded, undefined, start + 7), awarded);
  assert.deepEqual(withWeeklyBonuses(season, undefined, start + 21), awarded, "idle weeks earn no prize");
});

test("the Sunday season gets a split week's bonus even without another supporter point", () => {
  const old = structuredClone(INITIAL_SEASON);
  const start = monday(21000);
  old.startDay = start + 4 - SEASON_DAYS;
  const up = old.divisions.ENG[1][0]!;
  old.points[up] = 3;
  old.weeks = { [start]: { points: { [up]: 3 }, last: { [up]: start * DAY } } };
  const archived = withWeeklyBonuses(old, undefined, start + 80);
  assert.equal(archived.bonusPoints, undefined);
  const season = advance(archived);
  assert.ok(season.divisions.ENG[0].includes(up));
  const awarded = withWeeklyBonuses(season, archived, start + 7);
  assert.deepEqual(awarded.points, { [up]: 3 });
  assert.equal(awarded.weeks, undefined);
  assert.deepEqual(advance(awarded).points, {});
});

test("a prize can change promotion and qualification at a Monday rollover", () => {
  const season = structuredClone(INITIAL_SEASON);
  const end = monday(21000);
  season.startDay = end - SEASON_DAYS;
  const [top, lower] = season.divisions.ENG;
  const title = top[4]!;
  const promotion = lower[3]!;
  for (const id of [...top.slice(0, 4), ...lower.slice(0, 3)]) season.points[id] = 10;
  season.points[title] = season.points[promotion] = 9;
  season.weeks = { [end - 7]: {
    points: { [title]: 2, [promotion]: 2 },
    last: { [title]: (end - 1) * DAY, [promotion]: (end - 1) * DAY },
  } };
  assert.ok(!advance(season).divisions.ENG[0].includes(promotion));
  const final = withWeeklyBonuses(season, undefined, end);
  assert.equal(rank(final, "ENG", 0)[0], title);
  const next = advance(final);
  assert.ok(next.entries!.champions.includes(title));
  assert.ok(next.divisions.ENG[0].includes(promotion));
  assert.equal(withWeeklyBonuses(next, final, end + 7).bonusPoints, undefined);
});
