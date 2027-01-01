import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { applyFoundingMoves, FAN_LEAGUES, INITIAL_SEASON, isReserveName } from "../config/fanLeagues.ts";
import {
  advance, COUNTRIES, CUPS, cupBracket, cupRoundDays, EUROPE, promotionCount, promotionLimit, qualification,
  rank, roundDays, SEASON_DAYS, SOUTH_AMERICA, type Season,
} from "./fanLeagues.ts";

function fixture(): Season {
  const season = structuredClone(INITIAL_SEASON);
  season.startDay = 20_000;
  season.divisions.ESP = [[100, 99, 98, 97, 96, 95], [211, 212, 213, 214, 215]];
  return season;
}

describe("Fan Leagues", () => {
  it("seeds twelve leagues with unique clubs and stable opening tables", () => {
    assert.equal(INITIAL_SEASON.number, 1);
    assert.equal(INITIAL_SEASON.startDay, null);
    assert.deepEqual(FAN_LEAGUES.map(league => league.country), COUNTRIES);
    const sizes = {
      ENG: [20, 24, 24], ESP: [20, 20], GER: [18, 18], ITA: [20, 20],
      FRA: [18, 18], POR: [18, 15], TUR: [18, 20], NED: [18, 16],
      BRA: [20, 20, 24], ARG: [30, 36], URU: [16, 14], COL: [20, 16],
    };
    const ids = new Set<number>();
    for (const { country, clubs } of FAN_LEAGUES) {
      const divisions = INITIAL_SEASON.divisions[country];
      assert.deepEqual(divisions.map(tier => tier.length), sizes[country]);
      assert.deepEqual(divisions.flat(), clubs.map(club => club.id));
      assert.equal(new Set(clubs.map(club => club.shortName)).size, clubs.length);
      for (const club of clubs) {
        assert.ok(!ids.has(club.id), club.name);
        ids.add(club.id);
        if (club.crest) assert.ok(existsSync(`public${club.crest}`), club.crest);
        else {
          assert.ok((country === "POR" || country === "TUR" || country === "URU") && divisions[1].includes(club.id));
          assert.ok(club.tla, "A crest fallback requires a club abbreviation");
        }
      }
      for (const tier of divisions.keys()) {
        const names = rank(INITIAL_SEASON, country, tier).map(id => clubs.find(club => club.id === id)!.shortName);
        assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en")));
      }
    }
    assert.equal(ids.size, 521);
  });

  it("recognizes reserve names while keeping Willem II and Fortuna Sittard", () => {
    for (const name of ["Club B", "Club II", "Jong Club", "Club U21", "U-23 Club", "RC Celta Fortuna"]) {
      assert.ok(isReserveName(name), name);
    }
    for (const id of [156, 143]) assert.ok(INITIAL_SEASON.divisions.NED.flat().includes(id));
  });

  it("drops reserve scores before ranking and calculating promotion and relegation", () => {
    for (const [country, reserves] of [
      ["ESP", [131858, 20983]], ["POR", [901000002, 901000008, 901000009]],
      ["NED", [10597, 18748, 9983, 18278]],
    ] as const) {
      const old = structuredClone(INITIAL_SEASON);
      old.number = 2;
      old.startDay = 20000;
      const [top, lower] = old.divisions[country];
      for (const id of reserves) assert.ok(!old.divisions[country].flat().includes(id));
      lower.unshift(...reserves);
      const winner = lower.at(-1)!;
      old.points = { [winner]: 1 };
      old.last = { [winner]: 42 };
      old.roundPoints = {};
      old.bonusPoints = {};
      for (const id of reserves) {
        old.points[id] = 5;
        old.last[id] = 12;
        old.roundPoints[id] = [4];
        old.bonusPoints[id] = 1;
      }
      old.weeks = { 20000: { points: { ...old.points }, last: { ...old.last } } };
      const clean = applyFoundingMoves(old);
      assert.deepEqual(clean.divisions, INITIAL_SEASON.divisions);
      assert.deepEqual(clean.points, { [winner]: 1 });
      assert.deepEqual(clean.last, { [winner]: 42 });
      assert.deepEqual(clean.weeks, { 20000: { points: clean.points, last: clean.last } });
      assert.deepEqual(clean.bonusPoints, {});
      assert.deepEqual(clean.roundPoints, {});
      assert.equal(rank(clean, country, 1)[0], winner);
      assert.equal(promotionCount(clean, country), 1);
      assert.deepEqual(advance(clean).divisions[country][0], [...top.slice(0, -1), winner]);
      assert.deepEqual(applyFoundingMoves(clean), clean);
    }
  });

  it("seeds Brazil with the 2027 Série B and C exchanges and preserves existing votes", () => {
    const old = structuredClone(INITIAL_SEASON);
    const [top, middle] = old.divisions.BRA;
    const promoted = [21918, 20038, 20039, 20107];
    const relegated = [9966, 17333, 6154, 3459];
    old.divisions.BRA = [top, middle.filter(id => !promoted.includes(id)).concat(relegated)];
    old.points[9966] = 12;
    const restored = applyFoundingMoves(old);
    assert.deepEqual(restored.divisions.BRA[0], top);
    assert.ok(promoted.every(id => restored.divisions.BRA[1].includes(id)));
    assert.equal(restored.points[9966], 12);
    assert.deepEqual(new Set(restored.divisions.BRA[2]), new Set([
      ...relegated, 35322, 63524, 63843, 20017, 20379, 20024, 59879, 20043, 64052, 20062,
      64742, 20065, 40387, 20164, 9460, 6196, 9965, 6277, 900000027, 17325,
    ]));
    old.number = 2;
    const later = applyFoundingMoves(old);
    assert.deepEqual(later.divisions.BRA.slice(0, 2), old.divisions.BRA);
    assert.deepEqual(new Set(later.divisions.BRA.flat()), new Set(restored.divisions.BRA.flat()));
    assert.equal(later.divisions.BRA[2]!.length, 24);
  });

  it("applies the 2026 Brazilian and Argentine exchanges once, preserving points and subsequent promotions", () => {
    const old = structuredClone(INITIAL_SEASON);
    old.startDay = 20815;
    old.points[124] = 1;
    old.last[124] = old.startDay * 86400000;
    old.divisions.BRA = [old.divisions.BRA[1], old.divisions.BRA[0]];
    old.divisions.ARG = [old.divisions.ARG[1], old.divisions.ARG[0]];
    const first = applyFoundingMoves(old);
    assert.deepEqual(first.points, old.points);
    assert.deepEqual(first.last, old.last);
    assert.equal(first.startDay, old.startDay);
    for (const [country, promoted, relegated] of [
      ["BRA", [18127, 6270, 6272, 9973], [6086, 1936, 4936, 9318]],
      ["ARG", [6756, 18260], [9739, 19685]],
    ] as const) {
      const [top, lower] = first.divisions[country];
      assert.ok(promoted.every(id => top.includes(id) && !lower.includes(id)));
      assert.ok(relegated.every(id => lower.includes(id) && !top.includes(id)));
      for (const id of relegated) first.points[id] = 5;
    }
    const second = applyFoundingMoves(advance(first));
    assert.ok(second.divisions.BRA[0].includes(6086));
    assert.ok(second.divisions.ARG[0].includes(9739));
  });

  it("upgrades six-country saves without resetting supported clubs or previous fan promotions", () => {
    const first = structuredClone(INITIAL_SEASON);
    first.startDay = 20_000;
    const promoted = first.divisions.ENG[1][1]!;
    first.points[promoted] = 3;
    const later = advance(first);
    later.points[promoted] = 2;
    later.last[promoted] = 20_061 * 86400000;
    const old = structuredClone(later);
    for (const country of ["FRA", "POR", "TUR", "NED", "URU", "COL"] as const) {
      Reflect.deleteProperty(old.divisions, country);
    }
    const restored = applyFoundingMoves(old);
    assert.deepEqual(restored, later);
    assert.ok(restored.divisions.ENG[0].includes(promoted));
    assert.equal(Object.keys(old.divisions).length, 6);
  });

  it("orders by points, earliest time reaching that total, then prior order without changing history", () => {
    const season = fixture();
    season.points = { 100: 2, 99: 2, 97: 3, 95: 2 };
    season.last = { 100: 500, 99: 300, 97: 800, 95: 300 };
    assert.deepEqual(rank(season, "ESP", 0), [97, 99, 95, 100, 98, 96]);
    assert.deepEqual(season.divisions.ESP[0], [100, 99, 98, 97, 96, 95]);
  });

  it("allocates all 128 continental places by country and table position", () => {
    assert.equal(EUROPE.length, 8);
    assert.equal(SOUTH_AMERICA.length, 4);
    for (const country of EUROPE) {
      assert.equal(roundDays(country), 12);
      for (const position of [1, 2, 3, 4]) assert.equal(qualification(country, position), "champions");
      for (const position of [5, 6, 7, 8]) assert.equal(qualification(country, position), "europa");
      for (const position of [9, 10, 11, 12]) assert.equal(qualification(country, position), "conference");
      assert.equal(qualification(country, 13), null);
    }
    for (const country of SOUTH_AMERICA) {
      assert.equal(roundDays(country), 15);
      const count = country === "BRA" || country === "ARG" ? 5 : 3;
      for (let position = 1; position <= count; position++) {
        assert.equal(qualification(country, position), "libertadores");
      }
      for (let position = count + 1; position <= 2 * count; position++) {
        assert.equal(qualification(country, position), "sudamericana");
      }
      assert.equal(qualification(country, count * 2 + 1), null);
    }
    for (const country of COUNTRIES) {
      for (const position of [0, 1.5, 100, NaN]) assert.equal(qualification(country, position), null);
    }
  });

  it("qualifies from the previous final tables, retaining zero-point places and stable seeds", () => {
    const first = structuredClone(INITIAL_SEASON);
    first.startDay = 20_000;
    for (const cup of CUPS) assert.deepEqual(cupBracket(first, cup, 20_030), []);
    const english = first.divisions.ENG[0].at(-1)!;
    const spanish = first.divisions.ESP[0].at(-1)!;
    const runnerUp = first.divisions.ENG[0][0]!;
    const promoted = first.divisions.ENG[1][0]!;
    first.points = { [english]: 50, [spanish]: 50, [runnerUp]: 49, [promoted]: 1000 };
    first.last = { [english]: 300, [spanish]: 200, [runnerUp]: 100, [promoted]: 150 };
    const second = advance(first);
    const entries = second.entries!;
    assert.deepEqual(entries.champions.slice(0, 2), [spanish, english]);
    assert.equal(entries.champions[8], runnerUp);
    assert.ok(second.divisions.ENG[0].includes(promoted));
    assert.ok(!entries.champions.includes(promoted));
    assert.equal(new Set(Object.values(entries).flat()).size, 128);
    assert.deepEqual(new Set(entries.sudamericana), new Set([
      ...first.divisions.BRA[0].slice(5, 10), ...first.divisions.ARG[0].slice(5, 10),
      ...first.divisions.URU[0].slice(3, 6), ...first.divisions.COL[0].slice(3, 6),
    ]));
    const seeds = structuredClone(entries);
    second.points[second.divisions.ENG[0].at(-1)!] = 1;
    const third = advance(second);
    assert.notDeepEqual(third.entries, seeds);
    assert.deepEqual(second.entries, seeds);
    assert.equal(third.roundPoints, undefined);
  });

  it("opens each cup in season two and freezes winners at each UTC round boundary", () => {
    const season = advance({ ...structuredClone(INITIAL_SEASON), startDay: 20_000 });
    const start = season.startDay!;
    for (const cup of CUPS) {
      const seeds = season.entries![cup];
      const duration = cupRoundDays(cup);
      const bracket = cupBracket(season, cup, start);
      const southern = cup === "libertadores" || cup === "sudamericana";
      assert.equal(duration, southern ? 15 : 12);
      assert.deepEqual(bracket.map(r => r.ties.length), southern ? [8, 4, 2, 1] : [16, 8, 4, 2, 1]);
      assert.equal(bracket[0]!.status, "live");
      assert.equal(bracket[0]!.startDay, start);
      assert.equal(bracket.at(-1)!.endDay, start + SEASON_DAYS);
      assert.ok(bracket.slice(1).every(r => r.status === "upcoming" && r.ties.every(t => t.home === null && t.away === null)));
      const { home, away } = bracket[0]!.ties[0]!;
      assert.equal(home, seeds[0]!);
      assert.ok(away !== null);
      season.roundPoints = { [home]: [1], [away]: [4, 0] };
      const live = cupBracket(season, cup, start + duration - 1)[0]!;
      assert.deepEqual(live.ties[0], { home, away, homePoints: 1, awayPoints: 4, winner: null });
      const next = cupBracket(season, cup, start + duration);
      assert.equal(next[0]!.status, "complete");
      assert.equal(next[0]!.ties[0]!.winner, away);
      assert.equal(next[1]!.status, "live");
      assert.equal(next[1]!.ties[0]!.home, away);
      assert.equal(next[1]!.ties[0]!.homePoints, 0);
      const complete = cupBracket(season, cup, start + SEASON_DAYS);
      assert.ok(complete.every(r => r.status === "complete" && r.ties.every(t => t.winner !== null)));
      assert.equal(complete[1]!.ties[0]!.winner, next[1]!.ties[0]!.away, "higher seed wins a tied score, even as away club");
      assert.equal(complete.at(-1)!.ties[0]!.winner, seeds[1]);
      season.roundPoints[away] = [4, 2, 2, 2, 2];
      assert.equal(cupBracket(season, cup, start + SEASON_DAYS).at(-1)!.ties[0]!.winner, away);
      assert.equal(advance(season).roundPoints, undefined);
    }
  });

  it("keeps idle leagues intact and never promotes zero-point teams", () => {
    assert.throws(() => advance(INITIAL_SEASON), /first point/);
    const season = fixture();
    assert.equal(promotionCount(season, "ESP"), 0);
    assert.deepEqual(advance(season).divisions, season.divisions);
    season.points = { 214: 1, 215: 2, 211: 0 };
    assert.equal(promotionCount(season, "ESP"), 2);
    const next = advance(season);
    assert.deepEqual(next.divisions.ESP, [[100, 99, 98, 97, 215, 214], [96, 95, 211, 212, 213]]);
  });

  it("swaps four clubs only in Brazil and requires each promoted club to have points", () => {
    const season = fixture();
    const [top, lower] = season.divisions.BRA;
    for (const country of COUNTRIES) assert.equal(promotionLimit(country), country === "BRA" ? 4 : 3);
    for (const id of lower.slice(0, 3)) season.points[id] = 1;
    assert.equal(promotionCount(season, "BRA"), 3);
    assert.deepEqual(advance(season).divisions.BRA[0], [...top.slice(0, -3), ...lower.slice(0, 3)]);
    for (const id of lower.slice(3, 5)) season.points[id] = 1;
    assert.equal(promotionCount(season, "BRA"), 4);
    assert.deepEqual(advance(season).divisions.BRA, [
      [...top.slice(0, -4), ...lower.slice(0, 4)],
      [...top.slice(-4), ...lower.slice(4)],
      season.divisions.BRA[2],
    ]);
  });

  for (const [country, slots] of [["ENG", 3], ["BRA", 4]] as const) {
    it(country + " preserves existing saves and exchanges clubs at both boundaries independently", () => {
      const old = advance(fixture());
      const [top, middle, bottom] = old.divisions[country];
      old.divisions[country] = [top, middle];
      old.points[middle[0]!] = 2;
      const restored = applyFoundingMoves(old);
      assert.deepEqual(restored.divisions[country], [top, middle, bottom]);
      assert.equal(old.divisions[country].length, 2);
      assert.equal(restored.points[middle[0]!], 2);
      for (const id of bottom!.slice(0, slots + 1)) restored.points[id] = 1;
      const next = advance(restored);
      assert.deepEqual(next.divisions[country], [
        [...top.slice(0, -1), middle[0]],
        [top.at(-1), ...middle.slice(1, -slots), ...bottom!.slice(0, slots)],
        [...middle.slice(-slots), ...bottom!.slice(slots)],
      ]);
      assert.deepEqual(applyFoundingMoves(next).divisions, next.divisions);
      assert.deepEqual(advance(next).divisions, next.divisions);
    });
  }

  it("swaps at most three teams in Spain and builds later seasons from completed fan tables alone", () => {
    const season = fixture();
    season.points = { 95: 1, 212: 2, 213: 4, 214: 3, 215: 2 };
    season.last = { 95: 1, 212: 2, 213: 3, 214: 4, 215: 5 };
    const snapshot = structuredClone(season);
    assert.equal(promotionCount(season, "ESP"), 3);
    const second = advance(season);
    assert.deepEqual(season, snapshot);
    assert.deepEqual([second.number, second.startDay, second.points, second.last], [2, 20_060, {}, {}]);
    assert.deepEqual(second.divisions.ESP, [[95, 100, 99, 213, 214, 212], [98, 97, 96, 215, 211]]);
    assert.deepEqual(second.divisions.ENG, season.divisions.ENG);
    second.points = { 213: 10, 97: 2 };
    const third = advance(second);
    assert.deepEqual(third.divisions.ESP, [[213, 95, 100, 99, 214, 97], [212, 98, 96, 215, 211]]);
    assert.equal(third.startDay, 20_120);
  });

  it("preserves every division and avoids domestic opening ties through ten season changes", () => {
    let season: Season = { ...structuredClone(INITIAL_SEASON), startDay: 20_000 };
    const countries = new Map(FAN_LEAGUES.flatMap(l => l.clubs.map(c => [c.id, l.country] as const)));
    for (let n = 0; n < 10; n++) {
      for (const { country } of FAN_LEAGUES) {
        for (const id of season.divisions[country].flat()) {
          season.points[id] = (id + n) % 7;
          season.last[id] = id;
        }
      }
      const next = advance(season);
      for (const cup of CUPS) {
        const expected = COUNTRIES.flatMap(c => rank(season, c, 0).filter((_, i) => qualification(c, i + 1) === cup));
        const seeds = next.entries![cup];
        assert.equal(seeds.length, cup === "libertadores" || cup === "sudamericana" ? 16 : 32);
        assert.deepEqual(new Set(seeds), new Set(expected));
        const first = cupBracket(next, cup, next.startDay!)[0]!.ties;
        assert.deepEqual(new Set(first.flatMap(t => [t.home, t.away])), new Set(seeds));
        for (const tie of first) assert.notEqual(countries.get(tie.home!), countries.get(tie.away!));
      }
      for (const { country, clubs } of FAN_LEAGUES) {
        const [top, lower] = next.divisions[country];
        const [previousTop, previousLower] = season.divisions[country];
        assert.equal(top.length, previousTop.length);
        assert.equal(lower.length, previousLower.length);
        const third = next.divisions[country][2];
        if (third) {
          const places = promotionLimit(country);
          assert.equal(third.length, season.divisions[country][2]!.length);
          assert.deepEqual(third.slice(0, places), rank(season, country, 1).slice(-places));
          assert.deepEqual(lower.slice(-places), rank(season, country, 2).slice(0, places));
        }
        assert.deepEqual(new Set(next.divisions[country].flat()), new Set(clubs.map(club => club.id)));
        const places = country === "BRA" ? 4 : 3;
        assert.deepEqual(top.filter(id => previousLower.includes(id)), rank(season, country, 1).slice(0, places));
        assert.deepEqual(lower.filter(id => previousTop.includes(id)), rank(season, country, 0).slice(-places));
      }
      season = next;
    }
  });
});
