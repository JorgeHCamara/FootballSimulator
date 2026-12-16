import assert from "node:assert/strict";
import { test } from "node:test";
import { contention, evolve, expectations, momentum, standard, type Attributes } from "./clubEvolution.ts";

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
