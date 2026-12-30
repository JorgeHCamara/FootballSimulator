import { strict as assert } from "node:assert";
import { test } from "node:test";
import { FAN_LEAGUES, INITIAL_SEASON } from "../../../config/fanLeagues.ts";
import { DAY } from "../../../lib/fanLeagueState.ts";
import { advance, cupBracket, SEASON_DAYS, type Season } from "../../../lib/fanLeagues.ts";
import { monday } from "../../../lib/fanWeeks.ts";
import { cardIntent, cardPath, invitePath } from "./invite.ts";
import { fanCard, type FanCard } from "./rally.ts";
import { weeklyCopy } from "./weeklyCopy.ts";

const start = monday(21000);
const week = { rally: "week", v: 123 } as const;
const auto = { rally: "auto", v: 123 } as const;
const club = (id: number) => FAN_LEAGUES.flatMap(l => l.clubs).find(c => c.id === id)!;
const [first, second] = INITIAL_SEASON.divisions.POR;
const sporting = club(2250);
const benfica = club(1929);
function sample() {
  const season: Season = structuredClone(INITIAL_SEASON);
  season.startDay = start - 7;
  season.points = { [sporting.id]: 60, [benfica.id]: 55 };
  season.weeks = {
    [start]: { points: { [sporting.id]: 24, [benfica.id]: 29 }, last: { [sporting.id]: 2, [benfica.id]: 1 } },
    [start - 7]: { points: { [sporting.id]: 32, [benfica.id]: 26 }, last: { [sporting.id]: 2, [benfica.id]: 1 } },
  };
  return { season, history: [], now: (start + 6.5) * DAY };
}

function sixClubRace(current: number[], previous: number[]) {
  const state = sample();
  const clubs = first.slice(0, 6).map(club);
  const scores = (values: number[]) => Object.fromEntries(clubs.map(({ id }, i) => [id, values[i]!]));
  const last = scores([1, 2, 3, 4, 5, 6]);
  const points = scores(current);
  state.season.weeks![start] = { points, last };
  state.season.weeks![start - 7] = { points: scores(previous), last };
  return { state, clubs, points };
}

function assertNoWeeklyStats(card: FanCard) {
  assert.equal(card.detail, undefined);
  assert.doesNotMatch(card.message, /#\d|\d\s*\/\s*\d|%|1st place|1º lugar|1\.er puesto|undefined/);
}

test("a weekly rally shows the live gap and deadline without the standings line", () => {
  const state = sample();
  const card = fanCard("en", state, FAN_LEAGUES, sporting, week)!;
  // The leader has 29/26. Sporting needs 36/32 to pass them, irrespective of the raw point gap.
  assert.equal(card.headline, "12 more points could put us in first place!");
  assertNoWeeklyStats(card);
  assert.match(card.period, /This week.*23:59 UTC/);
  assert.match(card.message, /Who’s got a \+1 left today\?/);
  state.now -= DAY;
  assert.doesNotMatch(fanCard("en", state, FAN_LEAGUES, sporting, week)!.period, /23:59 UTC/);
  state.season.weeks![start]!.points[sporting.id] = 29;
  assert.equal(fanCard("en", state, FAN_LEAGUES, sporting, week)!.headline, "7 more points could put us in first place!");
  assert.match(fanCard("en", state, FAN_LEAGUES, benfica, week)!.headline, /stay on top/);
  const empty = fanCard("en", state, FAN_LEAGUES, club(second[0]!), week)!;
  assert.equal(empty.headline, "1 more point could put us in the Top 5!");
  assert.match(empty.message, /Potential bonus · \+1 season point\n/);
  assertNoWeeklyStats(empty);
});

test("the performance leader can win with fewer fan points and the unpaid club sees a fifth-place target", () => {
  const { state, clubs } = sixClubRace([100, 80, 60, 40, 20, 10], [100, 20, 40, 32, 26, 20]);
  // The division median is 50. The second-highest scorer is first at 400% of its target.
  const projected = clubs.map(c => fanCard("en", state, FAN_LEAGUES, c, week)!);
  assert.deepEqual(projected.map(c => c.bonus?.amount), ["+15", "+50", "+35", "+25", "+10", "+10"]);
  assert.match(projected[1]!.headline, /stay on top/);
  projected.forEach(assertNoWeeklyStats);
  assert.equal(projected[4]!.bonus?.label, weeklyCopy.en.projected);
  assert.equal(projected[4]!.headline, "85 more points could put us in first place!");
  assert.equal(projected[5]!.headline, "6 more points could put us in the Top 5!", "16/20 beats 20/26");
  assert.match(projected[5]!.message, /Potential bonus · \+10 season points/);

  state.now = (start + 7) * DAY;
  assert.equal(fanCard("en", state, FAN_LEAGUES, clubs[0]!, { winner: start }), undefined);
  const won = fanCard("en", state, FAN_LEAGUES, clubs[1]!, { winner: start })!;
  assert.match(won.message, /Bonus earned · \+50 season points/);
  assertNoWeeklyStats(won);
});

test("a chaser sees its own capped prize at the target, then the same cap on a winning celebration", () => {
  const { state, clubs, points } = sixClubRace([140, 130, 120, 100, 50, 10], [50, 50, 50, 50, 50, 1]);
  const chaser = clubs[5]!;

  // A quarter of 50 rounds up to 13. Passing fifth's 100% takes 14 points.
  assert.equal(fanCard("en", state, FAN_LEAGUES, clubs[4]!, week)!.bonus?.amount, "+22");
  const chase = fanCard("en", state, FAN_LEAGUES, chaser, week)!;
  assertNoWeeklyStats(chase);
  assert.equal(chase.headline, "4 more points could put us in the Top 5!");
  assert.match(chase.message, /Potential bonus · \+14 season points/);
  points[chaser.id] = 14;
  const fifth = fanCard("en", state, FAN_LEAGUES, chaser, week)!;
  assert.equal(fifth.bonus?.label, weeklyCopy.en.projected);
  assert.equal(fifth.bonus?.amount, chase.bonus?.amount);

  // 37/13 beats 140/50. The winner's score also caps the base for second place.
  points[chaser.id] = 37;
  assert.equal(fanCard("en", state, FAN_LEAGUES, chaser, week)!.bonus?.amount, "+37");
  assert.equal(fanCard("en", state, FAN_LEAGUES, clubs[0]!, week)!.bonus?.amount, "+26");
  state.now = (start + 7) * DAY;
  const win = fanCard("en", state, FAN_LEAGUES, chaser, { winner: start })!;
  assert.match(win.message, /Bonus earned · \+37 season points/);
});

test("a four-week target includes quiet weeks, keeps half points and respects the first club to reach a tie", () => {
  const state = sample();
  const { season } = state;
  season.startDay = start - 28;
  const weeks = season.weeks!;
  for (const [i, score] of [8, 9, 20, 0].entries()) {
    weeks[start - (i + 1) * 7] = {
      points: { [benfica.id]: 11, ...(score && { [sporting.id]: score }) },
      last: { [benfica.id]: 1, ...(score && { [sporting.id]: 2 }) },
    };
  }
  weeks[start]!.points = { [sporting.id]: 17, [benfica.id]: 22 };
  const card = fanCard("en", state, FAN_LEAGUES, sporting, week)!;
  // Sporting's 17/8.5 ties Benfica's 22/11. The earlier finish decides the title and payout.
  assert.equal(card.bonus?.amount, "+14");
  assert.equal(card.headline, "1 more point could put us in first place!");
  assert.equal(fanCard("pt", state, FAN_LEAGUES, sporting, week)!.headline, "Com mais 1 ponto, podemos liderar!");
  assert.equal(fanCard("es", state, FAN_LEAGUES, sporting, week)!.headline, "¡Con 1 punto más podríamos liderar!");
  weeks[start]!.last[sporting.id] = 0;
  const leader = fanCard("en", state, FAN_LEAGUES, sporting, week)!;
  assert.equal(leader.headline, "Help us stay on top!");
  assert.equal(leader.bonus?.amount, "+17");
});

test("weekly cards separate the prize from the race and use the same localized bonus in the caption", () => {
  const state = sample();
  for (const locale of ["en", "pt", "es"] as const) {
    const race = fanCard(locale, state, FAN_LEAGUES, sporting, week)!;
    const win = fanCard(locale, state, FAN_LEAGUES, sporting, { winner: start - 7 })!;
    assert.notEqual(race.bonus?.label, win.bonus?.label);
    const automatic = fanCard(locale, state, FAN_LEAGUES, sporting, auto)!;
    for (const [card, amount] of [[race, 19], [win, 29], [automatic, 19]] as const) {
      assertNoWeeklyStats(card);
      assert.ok(card.message.includes(sporting.shortName));
      assert.ok(card.message.includes(card.headline));
      assert.ok(card.message.includes(card.period));
      assert.ok(card.bonus);
      assert.equal(card.bonus.amount, "+" + amount.toLocaleString(locale));
      assert.equal(card.bonus.unit, weeklyCopy[locale].bonusUnit(amount));
      assert.ok(card.message.includes(card.bonus.label + " · " + weeklyCopy[locale].bonus(amount)));
    }
    assert.equal(race.bonus?.label, weeklyCopy[locale].projected);
  }
  // Weekly and season deadlines coincide. Only the explicitly weekly rally offers a prize.
  state.season.startDay = start + 7 - SEASON_DAYS;
  const season = fanCard("en", state, FAN_LEAGUES, sporting, auto)!;
  assert.equal(season.bonus, undefined);
  assert.ok(!season.message.includes(weeklyCopy.en.projected));
  assert.ok(fanCard("en", state, FAN_LEAGUES, sporting, week)!.bonus);
});

test("the promotion line and actual relegation places give clubs reachable targets", () => {
  const state = sample();
  const challenger = club(second[4]!);
  const bottom = club(first.at(-1)!);
  state.season.points = Object.fromEntries(first.map(id => [id, 20]));
  state.season.points[bottom.id] = 17;
  second.slice(0, 5).forEach((id, i) => { state.season.points[id] = [55, 44, 21, 20, 19][i]!; });
  const up = fanCard("en", state, FAN_LEAGUES, challenger, auto)!;
  assert.equal(up.bonus, undefined);
  assert.match(up.headline, /^3 points.*promotion/);
  assert.ok(up.detail?.includes(club(second[2]!).shortName));
  assert.match(fanCard("en", state, FAN_LEAGUES, bottom, auto)!.headline, /^4 points.*drop zone/);
  assert.equal(fanCard("en", state, FAN_LEAGUES, bottom, week)!.period.startsWith("This week"), true);
});

test("a cup invite uses only the live tie and does not change the bracket", () => {
  const season = advance({ ...INITIAL_SEASON, startDay: start - 60 });
  const tie = cupBracket(season, "champions", start)[0]!.ties[0]!;
  season.roundPoints = { [tie.home!]: [5], [tie.away!]: [7] };
  const before = structuredClone(season);
  const state = { season, history: [], now: start * DAY };
  const card = fanCard("en", state, FAN_LEAGUES, club(tie.home!), { rally: "cup", v: 1 })!;
  assert.match(card.period, /Champions League/);
  assert.ok(card.detail?.includes(club(tie.away!).shortName));
  assert.equal(card.headline, "3 points to take the lead!");
  assert.equal(card.bonus, undefined);
  assert.ok(!card.message.includes(weeklyCopy.en.projected));
  assert.deepEqual(season, before);
});

test("celebrations require the real winner of a completed Monday–Sunday week", () => {
  const state = sample();
  const intent = { winner: start - 7 };
  for (const locale of ["en", "pt", "es"] as const) {
    const card = fanCard(locale, state, FAN_LEAGUES, sporting, intent)!;
    assert.equal(card.kind, "winner");
    assert.equal(card.headline, weeklyCopy[locale].clubOfWeek);
    assert.ok(card.message.includes(sporting.shortName));
    assertNoWeeklyStats(card);
    assert.ok(card.period.includes("Primeira Liga"));
    assert.equal(fanCard(locale, state, FAN_LEAGUES, benfica, intent), undefined);
    assert.equal(fanCard(locale, state, FAN_LEAGUES, benfica, { winner: start }), undefined);
    assert.equal(fanCard(locale, state, FAN_LEAGUES, sporting, { winner: start - 6 }), undefined);
    assert.equal(fanCard(locale, state, FAN_LEAGUES, club(second[0]!), intent), undefined);
  }
});

test("all localized rally and celebration captions are free of emojis and em dashes", () => {
  const state = sample();
  const finalWeek = sample();
  finalWeek.season.startDay = start + 7 - SEASON_DAYS;
  const season = advance({ ...INITIAL_SEASON, startDay: start - 60 });
  const tie = cupBracket(season, "champions", start)[0]!.ties[0]!;
  const cup = { season, history: [], now: start * DAY };
  for (const locale of ["en", "pt", "es"] as const) {
    const cards = [
      fanCard(locale, state, FAN_LEAGUES, sporting, week),
      fanCard(locale, state, FAN_LEAGUES, benfica, week),
      fanCard(locale, state, FAN_LEAGUES, club(second[0]!), week),
      fanCard(locale, state, FAN_LEAGUES, sporting, { winner: start - 7 }),
      fanCard(locale, finalWeek, FAN_LEAGUES, sporting, auto),
      fanCard(locale, cup, FAN_LEAGUES, club(tie.home!), { rally: "cup", v: 1 }),
    ];
    for (const card of cards) {
      assert.ok(card);
      if (card.bonus) assertNoWeeklyStats(card);
      assert.doesNotMatch(card.message, /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3\u2014]/u);
    }
  }
});

test("plain invites stay valid, share parameters do not accept scores or arbitrary text", () => {
  assert.equal(invitePath("pt", 2250), "/pt/fan-leagues/club/2250");
  assert.equal(cardPath("pt", 2250, true, week), "/pt/fan-leagues/club/2250/opengraph-image?rally=week&v=123&format=story");
  assert.equal(cardIntent({ winner: "abc", headline: "Winner" }), undefined);
  assert.deepEqual(cardIntent({ rally: "week", points: "999", v: "123" }), week);
  assert.deepEqual(cardIntent({ winner: "21000", score: "777" }), { winner: 21000 });
});
