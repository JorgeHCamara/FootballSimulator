import assert from "node:assert/strict";
import { test } from "node:test";
import { fanClub, INITIAL_SEASON } from "../config/fanLeagues.ts";
import { DAY } from "./fanLeagueState.ts";
import { monday } from "./fanWeeks.ts";
import { homeFanMoments, weeklyMoment } from "./homeFanMoments.ts";

const start = monday(21000);
const now = (start + 3) * DAY;
const [first, second] = INITIAL_SEASON.divisions.ENG;
const a = first[0]!, b = first[1]!;

function snapshot() {
  const season = structuredClone(INITIAL_SEASON);
  season.startDay = start - 14;
  const points: Record<number, number> = {};
  const last: Record<number, number> = {};
  season.weeks = { [start]: { points, last } };
  return { season, history: [], now, points, last };
}

const hour = DAY / 24;
function activity(...claims: [number, number][]) {
  const state = snapshot();
  const recent = claims.sort((a, b) => b[1] - a[1]).map(([id, age]) => {
    const at = now - age;
    const previous = state.season.last[id] ?? 0;
    state.season.last[id] = at;
    state.season.points[id] = (state.season.points[id] ?? 0) + 1;
    return { id, at, previous };
  }).reverse();
  return { ...state, recent };
}

test("the two biggest hourly gains mix with events and races, one card per club", () => {
  const c = first[2]!, d = first[3]!;
  const state = activity([a, 10], [a, 20], [a, 30], [b, 1], [b, 40], [c, 50], [c, 60]);
  state.points[d] = 6;
  state.last[d] = now - 5;
  const cards = homeFanMoments(state);
  assert.deepEqual(cards.filter(m => m.kind === "streak").map(m => [m.id, m.value, m.hours, m.at]),
    [[a, 3, 1, undefined], [b, 2, 1, undefined]]);
  assert.equal(cards[1]?.kind, "target");
  assert.equal(cards.length, 5);
  assert.equal(new Set(cards.map(m => m.id)).size, 5);
  assert.ok(!weeklyMoment(cards[0]!));
});

test("choose the shortest active window, excluding the exact cutoff and Monday prizes", () => {
  for (const hours of [1, 6, 24]) {
    const state = activity([a, 0], [a, hours * hour - 1], [a, hours * hour]);
    state.season.bonusPoints = { [a]: 5 };
    state.season.points[a]! += 5;
    assert.deepEqual(homeFanMoments(state)[0], { id: a, country: "ENG", tier: 0, kind: "streak", value: 2, hours });
  }
});

test("no streak from isolated, stale or truncated points, even with a high season total", () => {
  const truncated = activity([a, 5], [a, 10], [a, 15]);
  truncated.recent.pop();
  for (const state of [truncated, activity([a, 0], [b, 1]), activity([a, DAY], [a, DAY + 1])]) {
    assert.ok(homeFanMoments(state).every(m => m.kind !== "streak"));
  }
});

test("no snapshot or idle season still has five real rally destinations and no activity claims", () => {
  for (const state of [undefined, { season: INITIAL_SEASON, history: [], now }, snapshot()]) {
    const cards = homeFanMoments(state);
    assert.equal(cards.length, 5);
    assert.equal(new Set(cards.map(m => m.id)).size, 5);
    assert.ok(cards.every(m => m.kind === "invite" && fanClub(String(m.id)) && !m.at && !m.value));
  }
});

test("a two-point gap is not three points to overtake and a positive tie is not a lead change", () => {
  const state = snapshot();
  const { points, last } = state.season;
  points[a] = 10; points[b] = 8;
  last[a] = now - 40; last[b] = now - 10;
  assert.deepEqual(homeFanMoments(state)[0], { id: b, country: "ENG", tier: 0, kind: "behind", value: 2 });
  points[b] = 10;
  assert.equal(homeFanMoments(state)[0]!.kind, "level");
  points[b] = 1;
  assert.ok(!homeFanMoments(state).some(m => m.kind === "behind"));
});

test("a leader change needs the actual previous tie-break and leaves the cached state untouched", () => {
  const state = snapshot();
  state.season.points = { [a]: 9, [b]: 10 };
  state.season.last = { [a]: now - 30, [b]: now - 10 };
  const recent = [{ id: b, at: now - 10, previous: now - 20 }];
  const original = structuredClone(state);
  assert.deepEqual(homeFanMoments({ ...state, recent })[0], { id: b, country: "ENG", tier: 0, kind: "leader", at: now - 10 });
  assert.deepEqual(state, original);
  recent[0]!.previous = now - 40;
  assert.ok(!homeFanMoments({ ...state, recent }).some(m => m.kind === "leader"));
  assert.ok(!homeFanMoments(state).some(m => m.at));
});

test("promotion and relegation crossings on both sides of an English second tier", () => {
  const state = snapshot();
  const up = second[3]!, safe = second.at(-1)!;
  second.forEach((id, i) => {
    state.season.points[id] = i < 2 ? 10 : i < 4 ? 6 : 3;
    state.season.last[id] = now - 100;
  });
  state.season.points[up] = 7; state.season.points[safe] = 4;
  state.season.last[up] = now - 10; state.season.last[safe] = now - 20;
  const recent = [up, safe].map(id => ({ id, at: state.season.last[id]!, previous: now - 50 }));
  assert.deepEqual(homeFanMoments({ ...state, recent }).slice(0, 4).map(m => [m.kind, m.id]), [
    ["promotion", up], ["missedPromotion", second[2]], ["safe", safe], ["danger", second.at(-4)],
  ]);
});

test("weekly Top 5 entry and exit use performance ratios, independently of the domestic order", () => {
  const state = snapshot();
  const challenger = first[5]!;
  state.season.weeklyStart = start - 7;
  state.season.weeks![start - 7] = { points: { [challenger]: 12 }, last: { [challenger]: start * DAY - 1 } };
  first.slice(0, 6).forEach(id => {
    state.points[id] = id === challenger ? 5 : 2;
    state.last[id] = id === challenger ? now : now - 100;
    state.season.points[id] = state.points[id]!;
    state.season.last[id] = state.last[id]!;
  });
  const recent = [{ id: challenger, at: now, previous: now - 10, weeklyPrevious: now - 10 }];
  const cards = homeFanMoments({ ...state, recent });
  assert.deepEqual(cards.slice(0, 2).map(m => [m.kind, m.id, weeklyMoment(m)]), [
    ["topFive", challenger, true], ["outOfFive", first[4], true],
  ]);
  assert.ok(!homeFanMoments({ ...state, recent: [{ id: challenger, at: now, previous: now - 10 }] })
    .some(m => m.kind === "topFive"));
});

test("the first whole score meeting a half-point target dates the event, subsequent points do not", () => {
  const state = snapshot();
  for (const i of [1, 2]) state.season.weeks![start - 7 * i] = { points: { [a]: 7 + i }, last: { [a]: (start - 7 * i) * DAY } };
  state.points[a] = 9;
  state.last[a] = now - 60;
  assert.deepEqual(homeFanMoments(state)[0], { id: a, country: "ENG", tier: 0, kind: "target", at: now - 60 });
  state.points[a] = 10;
  assert.equal(homeFanMoments(state)[0]!.at, undefined);
  state.season.points[a] = 27; state.season.last[a] = now - 60;
  const recent = [
    { id: a, at: now - 60, previous: now - 120, weeklyPrevious: now - 120 },
    { id: a, at: now - 120, previous: now - 150, weeklyPrevious: now - 150 },
  ];
  assert.equal(homeFanMoments({ ...state, recent })[0]!.at, now - 120);
});

test("latest events first with a spot for an active race and no duplicate clubs", () => {
  const state = snapshot();
  first.slice(0, 7).forEach((id, i) => {
    state.points[id] = 6;
    state.last[id] = now - i;
  });
  const [leader, runner] = state.season.divisions.POR[0];
  state.season.points = { [leader!]: 12, [runner!]: 11 };
  state.season.last = { [leader!]: now - 30, [runner!]: now - 20 };
  const cards = homeFanMoments(state);
  assert.deepEqual(cards.map(m => m.id), [...first.slice(0, 4), runner]);
  assert.equal(cards[4]!.kind, "behind");
  assert.ok(!cards[4]!.at);
});

test("a climb inside the weekly Top 5 reports the new place, without claiming entry", () => {
  const state = snapshot();
  state.season.points = { [a]: 20, [b]: 10 };
  state.season.last = { [a]: now - 30, [b]: now };
  state.points[a] = 2; state.points[b] = 3;
  state.last[a] = now - 30; state.last[b] = now;
  const recent = [{ id: b, at: now, previous: now - 20, weeklyPrevious: now - 20 }];
  assert.deepEqual(homeFanMoments({ ...state, recent })[0],
    { id: b, country: "ENG", tier: 0, kind: "weeklyClimb", value: 1, at: now });
});

test("do not date a future score, or replay a point across the Monday reset", () => {
  const state = snapshot();
  state.points[a] = 6; state.last[a] = now + 1;
  state.season.points = { [a]: 8, [b]: 9 };
  state.season.last = { [a]: start * DAY - 30, [b]: start * DAY - 10 };
  const recent = [{ id: b, at: start * DAY - 10, previous: start * DAY - 20 }];
  assert.ok(homeFanMoments({ ...state, recent }).every(m => !m.at));
});
