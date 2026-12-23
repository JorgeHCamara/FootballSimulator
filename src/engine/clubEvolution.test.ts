import assert from "node:assert/strict";
import { test } from "node:test";
import { contention, developClub, evolve, expectations, leagueDepth, momentum, seasonStyle, standard, starting, STEP, strength, topFlightForm, topFlightForms, topFlightHistory, type Attributes } from "./clubEvolution.ts";

test("a favourite in a small league can be a continental outsider", () => {
  const q = (id: number) => id;
  const field = contention([72,80,83,87], q, "Champions League");
  const e = expectations([64,72,67,61], q, 1, 1, field);
  const favourite = e.get(72)!;
  assert.equal(favourite.domestic, 1);
  assert.ok(favourite.continental! < 0.1);
  assert.ok(favourite.qualification > favourite.relegation);
  assert.equal(e.get(64)!.continental, undefined);
});

test("controlled league trajectories follow calibration within two points", () => {
  const paths: Attributes[][] = [
    [[65,47,58],[70,52,62],[76,62,69],[80,71,75],[84,84,82],[86,93,86]],
    [[82,99,85],[79,98,83],[75,94,79],[72,89,75],[68,78,69],[66,69,65]],
  ];
  for (const [index, targets] of paths.entries()) {
    let club = targets[0]!;
    const changes: number[] = [];
    for (let year = 1; year <= 15; year++) {
      const place = index ? 16 : [1,3,1,2][year - 1] ?? 1;
      const position = Math.round(1 + 18 / (1 + Math.exp((club[0] - standard(0.9)) / 3)));
      const expected = {position, domestic: 0, qualification: 0, relegation: 0};
      const next = evolve(club, { tier: 0.9, teams: 20, place, expected, lower: false, champion: place === 1, poorYears: index ? year - 1 : 0 }, momentum(changes));
      changes.push(next[0] - club[0]);
      club = next;
      const target = targets[[0,1,3,5,10,15].indexOf(year)];
      if (target) club.forEach((x,i) => assert.ok(Math.abs(Math.round(x) - target[i]!) <= 2, String([year,club,target])));
    }
  }
});

test("continental achievements can transcend domestic limits, absence is neutral", () => {
  const expected = { position: 1, domestic: 1, relegation: 0, qualification: 1 };
  const year = {tier: 2.4, teams: 16, place: 1, lower: false, champion: true, expected};
  let home: Attributes = [65,30,50];
  let abroad = home;
  for (let n=0;n<20;n++) {
    assert.deepEqual(evolve(home, year), evolve(home, {...year, continental:{name:"Libertadores",round:16}}));
    home = evolve(home, year);
    abroad = evolve(abroad, {...year, continental:{name:"Libertadores",round:1}});
  }
  assert.ok(home[0] < 80 && abroad[0] > 90);
});

const serieA = {
  tier: 0.9, teams: 20, lower: false,
  expected: {position: 10, domestic: 0.1, relegation: 0, qualification: 0.5},
};

function trajectory(start: Attributes, finishes: number[], tier = serieA.tier) {
  let club = start;
  return finishes.map((place, i) => {
    const poorYears = finishes.slice(Math.max(0, i - 4), i).filter(p => p >= 15).length;
    club = evolve(club, {...serieA, tier, place, champion: place === 1, poorYears});
    return club[1];
  });
}

test("Sport earns lasting credit for contention but trophies separate the strongest histories", () => {
  const sport: Attributes = [65,47,58];
  const seconds = trajectory(sport, Array(50).fill(2));
  const contenders = trajectory(sport, Array.from({length: 20}, (_, i) => 2 + i % 3));
  const champions = trajectory(sport, [1,3,1,2,...Array(16).fill(1)]);
  assert.ok(champions[4]! >= 67 && champions[4]! <= 72);
  assert.ok(champions[14]! >= 89 && champions[14]! <= 95);
  assert.ok(seconds[19]! >= 80 && seconds[19]! < 83);
  assert.ok(contenders[19]! > 75 && contenders[19]! < seconds[19]!);
  for (const i of [4,9,14,19]) {
    assert.ok(champions[i]! > seconds[i]! && seconds[i]! > contenders[i]!);
    assert.ok(seconds[i]! > seconds[i - 1]!);
  }
  assert.ok(seconds[49]! > 85, "podium gains continue beyond the taper");
});

test("Flamengo retains prestige after one setback, can fall and can recover", () => {
  const path = trajectory([82,99,85], [...Array(15).fill(16), ...Array(15).fill(1)]);
  assert.ok(path[0]! > 97);
  assert.ok(path[3]! - path[4]! > 99 - path[0]!);
  assert.ok(path[14]! < 71);
  assert.ok(path[29]! > 90);
});

test("small clubs can become giants through sustained championships even in weaker leagues", () => {
  for (const tier of [0, 0.9, 2.4]) {
    const start: Attributes = [59,15,46];
    const titles = trajectory(start, Array(20).fill(1), tier);
    const ordinary = trajectory(start, Array(20).fill(10), tier);
    assert.ok(titles[0]! <= 20 && titles[19]! >= 89);
    assert.ok(ordinary[19]! < 30);
  }
});

test("unexpected flagship wins beat domestic titles and the surprise bonus tapers above 85", () => {
  const home = {...serieA, place: 1, champion: true};
  for (const name of ["Champions League", "Libertadores"]) {
    const win = (rep: number, contention: number) => evolve([65,rep,58], {
      ...serieA, place: 10, champion: false, continental: {name, round: 1},
      expected: {...serieA.expected, continental: contention},
    });
    const bonus = (rep: number) => win(rep, 0)[1] - win(rep, 1)[1];
    assert.ok(win(47, 0.1)[1] > evolve([65,47,58], home)[1]);
    assert.ok(win(80, 0.1)[1] > win(80, 1)[1]);
    assert.equal(bonus(85), 4);
    assert.ok(bonus(92) > 2 && bonus(92) < bonus(85));
    assert.equal(win(92, 0)[0], win(92, 1)[0]);
    assert.equal(win(92, 0)[2], win(92, 1)[2]);
  }
});

test("tactics evolve reproducibly without altering underlying quality", () => {
  const style = (year: number, identity = 1.2) => seasonStyle(identity, 472, 83, year);
  assert.equal(style(0), 1.2);
  const late = style(10);
  assert.notEqual(late, style(3));
  assert.notEqual(late, seasonStyle(1.2, 473, 83, 10));
  assert.notEqual(late, seasonStyle(1.2, 472, 86, 10));
  assert.equal(late, style(10));
  const retained = Math.log(late / style(10, 1)) / Math.log(1.2);
  assert.ok(retained > 0.1 && retained < 0.15);
  const ratio = (tempo: number) => {
    const [attack, defence] = strength(88, 1, tempo);
    return attack / defence;
  };
  assert.ok(Math.abs(ratio(late) - ratio(style(0))) < 1e-12);
});

test("Série A narrows the advantage at the top without reversing the order or adjusting Série B", () => {
  for (const q of [65, 72, 74, 80, 84, 89, 95]) {
    const normal = leagueDepth(q, 99, 90, 10);
    for (const code of ["PL", "PPL", "BSB"]) assert.deepEqual(leagueDepth(q, 99, 90, 10, code), normal);
    const edge = (x: number) => leagueDepth(x, 99, 90, 10, "BSA").edge;
    if (q <= 74) assert.equal(edge(q), 0);
    else assert.ok(edge(q) < normal.edge);
    assert.ok(STEP + edge(q + 1) - edge(q) > 0);
  }
});

test("recent Série A titles diminish domestic rewards without erasing the benefit of winning", () => {
  const club: Attributes = [78, 92, 79];
  const final = { ...serieA, place: 1, champion: true };
  const first = evolve(club, final);
  const repeat = evolve(club, { ...final, recentTitles: 1 });
  const sweep = evolve(club, { ...final, recentTitles: 4 });
  const second = evolve(club, { ...serieA, place: 2, champion: false });
  for (const i of [0, 2] as const) {
    assert.ok(first[i] > repeat[i] && repeat[i] > sweep[i] && sweep[i] > second[i]);
  }
  assert.equal(first[1], sweep[1]);
  const double = { ...final, continental: { name: "Libertadores", round: 1 } };
  assert.deepEqual(evolve(club, double), evolve(club, { ...double, recentTitles: 4 }));
});

test("United can rebuild after a bad opening season only if they survive and have backing", () => {
  const united = starting(78.19, 100, -2);
  const finish = { ...serieA, tier: 0, place: 17, champion: false };
  const summer = { league: "PL", club: 360, seed: 1, years: 0, preseason: 78.19 };
  const values = (seed: number) => developClub(united, finish, 0, { ...summer, seed });
  const seeds = Array.from({ length: 100 }, (_, i) => i);
  const recoveries = seeds.filter(seed => values(seed)[0] > united[0]);
  assert.ok(recoveries.length > 50 && recoveries.length < 90);
  const seed = recoveries[0]!;
  const success = { ...summer, seed };
  assert.deepEqual(values(seed), developClub(united, finish, 0, success));
  const normal = developClub(united, finish, 0, { ...success, league: "SA" });
  for (const change of [{ years: 1 }, { preseason: 76.2 }, { preseason: undefined }]) {
    assert.deepEqual(developClub(united, finish, 0, { ...success, ...change }), normal);
  }
  const down = { ...finish, place: 18, relegated: true };
  assert.deepEqual(developClub(united, down, 0, success), evolve(united, down));
  for (const weak of [[76.19, 70, 81], [76.19, 99, 75]] as Attributes[]) {
    assert.deepEqual(developClub(weak, finish, 0, success), developClub(weak, finish, 0, { ...success, league: "SA" }));
  }
});

test("Brazilian survival can fund a modest recovery but repeated struggles and relegation still hurt", () => {
  const club: Attributes = [73, 99, 78];
  const finish = { ...serieA, place: 16, champion: false };
  const draws = (poorYears: number) => Array.from({ length: 200 }, (_, seed) =>
    developClub(club, { ...finish, poorYears }, 0, { league: "BSA", seed, club: 1, years: 7 })[0]);
  const successes = (years: number) => draws(years).filter(q => q > club[0]).length;
  assert.ok(successes(0) > successes(1) && successes(1) > 0);
  assert.equal(successes(2), 0);
  assert.ok(Math.max(...draws(0)) <= club[0] + 1.5);
  const down = { ...finish, place: 17, relegated: true };
  assert.deepEqual(developClub(club, down, 0, { league: "BSA", seed: 1, club: 1, years: 7 }), evolve(club, down));
});

test("Bundesliga rotation can come from an affordable squad before reputation catches up", () => {
  // Mature Leverkusen, Leipzig and Stuttgart in the My World comparison.
  for (const team of [[81, 80, 79], [80, 70, 78], [78, 79, 77]] as Attributes[]) {
    const opening = leagueDepth(...team, 2, "BL1");
    const mature = leagueDepth(...team, 15, "BL1");
    assert.equal(opening.edge, 0);
    assert.ok(mature.edge > 0 && mature.edge < leagueDepth(89, 99, 89, 15, "BL1").edge);
    assert.equal(leagueDepth(...team, 4, "BL1").edge, mature.edge / 2);
    assert.equal(mature.noise, opening.noise);
    for (const league of ["BL2", "PL", "PD"]) assert.deepEqual(leagueDepth(...team, 15, league), opening);
  }
  assert.equal(leagueDepth(73, 80, 90, 10, "BL1").edge, 0);
  assert.equal(leagueDepth(85, 80, 71, 10, "BL1").edge, 0);
});

test("Bundesliga depth never takes away Bayern's existing advantage or stacks two bonuses", () => {
  for (const year of [0, 2, 3, 6, 20]) {
    for (let q = 86; q <= 99; q++) {
      const normal = leagueDepth(q, 99, 90, year);
      const german = leagueDepth(q, 99, 90, year, "BL1");
      assert.ok(german.edge >= normal.edge && german.edge <= 0.18);
      assert.equal(german.noise, normal.noise);
      if (q <= 89) assert.deepEqual(german, normal);
    }
  }
});

test("top-flight backing builds gradually, fades after relegation and cannot stack forever", () => {
  const finish = (place: number, teams = 20) => Array.from({ length: teams }, (_, i) => [i + 1 === place ? 7635 : i] as const);
  const history = (tables: ReturnType<typeof finish>[]) => topFlightHistory(tables, t => t).get(7635)!;
  const run = Array(12).fill(finish(12));
  const established = history(run);
  assert.deepEqual(history([...run, ...run]), established);
  assert.equal(history([...run, finish(0)]).years, 5.5);
  assert.ok(history([...run, finish(0), finish(0)]).years < 3);
  assert.equal(history(Array(8).fill(finish(7, 13))).recentRank, history(Array(8).fill(finish(10, 19))).recentRank);

  const evidence = { ...serieA, champion: false, place: 12 };
  const club: Attributes = [67, 47, 63];
  const baseline = evolve(club, evidence);
  const improved = evolve(club, { ...evidence, history: established });
  assert.ok(improved.every((rating, i) => rating > baseline[i]!));
  assert.deepEqual(evolve(club, { ...evidence, history: history(run.slice(0, 3)) }), baseline);
  const narrow = evolve(club, { ...evidence, history: history(Array(12).fill(finish(17))) });
  assert.equal(narrow[0], baseline[0]);
  assert.equal(narrow[2], baseline[2]);
  assert.ok(narrow[1] > baseline[1] && narrow[1] < improved[1]);
  assert.deepEqual(evolve(club, { ...evidence, history: history(Array(12).fill(finish(20))) }), baseline);
  for (const change of [{ lower: true }, { relegated: true, place: 18 }]) {
    const season = { ...evidence, ...change };
    assert.deepEqual(evolve(club, { ...season, history: established }), evolve(club, season));
  }
  // Even in the strongest league, competitive finishes alone cannot
  // subsidise a club already above the recruitment and resource targets.
  const funded: Attributes = [76, 80, 78];
  const strongest = { ...evidence, tier: 0 };
  assert.deepEqual(evolve(funded, { ...strongest, history: established }), evolve(funded, strongest));
  const elite: Attributes = [86, 92, 88];
  assert.deepEqual(evolve(elite, { ...evidence, history: established }), evolve(elite, evidence));
});

test("15 consecutive 16th places build Sport's reputation without protecting a fallen giant", () => {
  const sport = 7635;
  const replay = (initial: Attributes, place: number) => {
    const table = Array.from({ length: 20 }, (_, i) => [i + 1 === place ? sport : i] as const);
    const history: (typeof table)[] = [];
    let club = initial;
    for (let years = 0; years < 15; years++) {
      const position = Math.round(1 + 18 / (1 + Math.exp((club[0] - standard(serieA.tier)) / 3)));
      club = developClub(club, {
        ...serieA, place, champion: false, expected: { ...serieA.expected, position },
        poorYears: place >= 15 ? Math.min(4, years) : 0,
        history: topFlightHistory(history, rows => rows).get(sport),
      }, 0, { league: "BSA", seed: 1, club: sport, years });
      history.push(table);
    }
    return club;
  };
  // Mean attributes on promotion, with a starting Série B reputation of 47.
  const promoted: Attributes = [64.65, 46.24, 61.53];
  const [quality, reputation, resources] = replay(promoted, 16);
  assert.ok(reputation > 47 && reputation < 55, String(reputation));
  assert.ok(quality < 66 && resources < 66);
  const fifteenth = replay(promoted, 15)[1];
  assert.ok(reputation < fifteenth && fifteenth < replay(promoted, 12)[1]);
  const giant = replay([82, 99, 85], 16);
  assert.ok(giant[1] > reputation && giant[1] < 75);
});

test("domestic variation and the combined strength adjustment phase in over seasons four to seven", () => {
  const tier = 0.25;
  const q = standard(tier) + 15;
  for (const [completed, weight] of [[0, 0], [2, 0], [3, 0.25], [4, 0.5], [5, 0.75], [6, 1], [50, 1]] as const) {
    const raw = leagueDepth(q, 99, 90, completed);
    const league = topFlightForm(q, 99, 90, completed, "PD", tier);
    const combined = 15 + raw.edge / STEP;
    assert.ok(Math.abs(15 + league.edge / STEP - (combined - weight * 0.35 * (combined - 9))) < 1e-10);
    assert.ok(Math.abs(league.noise - (0.06 + weight * 0.025) * (1 - weight / 2)) < 1e-10);
    assert.deepEqual(topFlightForm(q, 99, 90, completed, "BSA", 0.9), leagueDepth(q, 99, 90, completed, "BSA"));
  }
  const base = standard(tier);
  assert.equal(topFlightForm(base + 9, 50, 70, 10, "PD", tier).edge, 0);
  assert.ok(Math.abs(topFlightForm(base, 50, 70, 10, "PD", tier).noise - 0.085) < 1e-10);
});

test("Bundesliga halves the adjustment and every improvement still adds match strength", () => {
  const raw = leagueDepth(89, 99, 90, 10, "BL1");
  const german = topFlightForm(89, 99, 90, 10, "BL1", 0.35);
  const normal = topFlightForm(89, 99, 90, 10, "SA", 0.35);
  assert.ok(Math.abs(german.edge - (raw.edge + normal.edge) / 2) < 1e-10);
  assert.ok(Math.abs(german.noise - 0.03625) < 1e-10);
  for (const [code, tier] of [["BL1", 0.35], ["PL", 0], ["BSA", 0.9], ["ECU", 1.9]] as const) {
    for (const completed of [0, 3, 5, 6, 50]) {
      const rating = (q: number) => q * STEP + topFlightForm(q, 99, 90, completed, code, tier).edge;
      for (let q = 48; q < 99; q++) assert.ok(rating(q + 1) > rating(q), code + " at " + q);
    }
  }
});

test("only the isolated domestic leader gives up 40% of the excess above six after turnover", () => {
  // Below the tier taper with no depth, so the input and effective gaps coincide.
  const squad = (id: number): Attributes => [id, 50, 65];
  for (const [completed, weight] of [[2, 0], [3, 0.25], [4, 0.5], [5, 0.75], [6, 1], [50, 1]] as const) {
    for (const gap of [5, 6, 6.5, 10, 12, 20]) {
      const rival = 80 - gap;
      const ids = [rival, 80, 55];
      const forms = topFlightForms(ids, squad, completed, "PL", 0);
      assert.deepEqual(forms, topFlightForms([...ids].reverse(), squad, completed, "PL", 0));
      for (const id of ids) {
        const raw = topFlightForm(...squad(id), completed, "PL", 0);
        const form = forms.get(id)!;
        assert.equal(form.noise, raw.noise);
        const reduction = id === 80 ? weight * 0.4 * Math.max(0, gap - 6) : 0;
        assert.ok(Math.abs((raw.edge - form.edge) / STEP - reduction) < 1e-10);
      }
    }
  }
});

test("rotation and tier adjustment determine the best rival before the gap is narrowed", () => {
  const squads: Attributes[] = [[89, 99, 90], [85, 55, 75], [84, 99, 90]];
  const raw = squads.map(row => topFlightForm(...row, 6, "BL1", 0.35));
  const strength = squads.map(([q], i) => q + raw[i]!.edge / STEP);
  assert.ok(strength[2]! > strength[1]!);
  const gap = strength[0]! - strength[2]!;
  assert.ok(gap > 6);
  const forms = topFlightForms([0, 1, 2], id => squads[id], 6, "BL1", 0.35);
  assert.ok(Math.abs((raw[0]!.edge - forms.get(0)!.edge) / STEP - 0.4 * (gap - 6)) < 1e-10);
  assert.deepEqual(forms.get(1), raw[1]);
  assert.deepEqual(forms.get(2), raw[2]);
});

test("ties, incomplete fields and Brazilian Série A keep their existing form", () => {
  const squad = (id: number): Attributes | undefined => id === 3 ? undefined : [id === 2 ? 60 : 93, 99, 92];
  for (const ids of [[0], [0, 1, 2], [0, 2, 3]]) {
    const forms = topFlightForms(ids, squad, 10, "ECU", 1.9);
    assert.deepEqual(forms.get(0), topFlightForm(...squad(0)!, 10, "ECU", 1.9));
    assert.equal(forms.get(3), undefined);
  }
  const brazil = topFlightForms([0, 2], squad, 10, "BSA", 0.9);
  assert.deepEqual(brazil.get(0), leagueDepth(...squad(0)!, 10, "BSA"));
});
