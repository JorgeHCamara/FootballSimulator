import { test } from "node:test";
import assert from "node:assert/strict";
import { activeEvent, catalogue, eligible, eventSeason, installment, readEvents, type ClubEvent, type ClubEvents, type EventEvidence } from "./clubEvents.ts";
import { firstDraw, hashSeed } from "./rng.ts";

function evidence(overrides: Partial<EventEvidence> = {}): EventEvidence {
  return { id: 23, key: 45, opening: [65,47,58], ordinary: [66,48,59], position: 2, expected: 7,
    champion: false, move: "up", ...overrides };
}

// Find a real draw in the specified fixed interval, without introducing a test RNG into the game.
function seedFor(kind: ClubEvent, year: number) {
  const order = Object.keys(catalogue) as ClubEvent[];
  const low = order.slice(0, order.indexOf(kind)).reduce((a,k) => a + catalogue[k].rate, 0);
  for (let seed = 0; seed < 100000; seed++) {
    const u = firstDraw(hashSeed(seed, "career", "club-events-v1", year, 45)) * 10000;
    if (u >= low && u < low + catalogue[kind].rate) return seed;
  }
  throw new Error(kind);
}

test("all eight schedules respect annual headroom, taper at the extremes and never change reputation", () => {
  assert.deepEqual(installment(evidence(), "takeover", 0), [66,48,62]);
  assert.deepEqual(installment(evidence(), "takeover", 1), [66,48,62]);
  assert.deepEqual(installment(evidence({ opening: [65,47,63] }), "takeover", 1), [66.75,48,62]);
  assert.deepEqual(installment(evidence({ opening: [65,47,60] }), "investment", 1), [66.35,48,60.5]);
  assert.deepEqual(installment(evidence({ opening: [82,99,85], ordinary: [79,98,83] }), "crisis", 0), [79,98,83]);
  assert.deepEqual(installment(evidence({ opening: [90,99,85], ordinary: [90,99,85] }), "generation", 1), [90.75,99,85]);
  assert.deepEqual(installment(evidence({ opening: [29,36,30], ordinary: [29,36,30] }), "instability", 0), [29,36,30]);
  for (const name of Object.keys(catalogue) as ClubEvent[]) {
    for (let i=0; i<catalogue[name].overall.length; i++) {
      const [q,r,b] = installment(evidence(), name, i);
      assert.ok(q >= 62 && q <= 70 && b >= 56 && b <= 62);
      assert.equal(r,48);
    }
  }
});

test("promotion, championship and distress gates use actual destinations and frozen expectations", () => {
  const check = (kind: ClubEvent, input: Partial<EventEvidence>) => eligible(kind, evidence(input), 20, 60);
  for (const kind of ["investment","takeover","recruitment","project","instability"] as const)
    assert.ok(!check(kind, { champion: true }));
  assert.ok(check("generation", { champion: true }));
  assert.ok(!check("generation", { ordinary: [87,99,90] }));
  assert.ok(!check("takeover", { ordinary: [65,47,63] }));
  assert.ok(check("investment", { position: 12 }));
  assert.ok(!check("project", { move: "same" }));
  assert.ok(check("project", { move: "same", previousTopHalf: true }));
  assert.ok(!check("recruitment", { move: "down" }));
  assert.ok(check("crisis", { move: "down" }));
  assert.ok(check("crisis", { ordinary: [66,48,70] }));
  assert.ok(!check("crisis", { move: "down", ordinary: [44,37,39] }));
  assert.ok(check("instability", { position: 11 }));
  assert.ok(!check("instability", { position: 10 }));
  assert.ok(!check("generation", { move: "out" }));
});

test("one fixed draw, no redistribution, stable identity and no replay on retry", () => {
  const seed = seedFor("takeover", 2);
  const a = evidence();
  const b = evidence({ id: 24, key: 32 });
  const first = eventSeason("career", seed, 1, [[a,b]]);
  assert.deepEqual(first.changes.get(a.id), [66,48,62]);
  assert.deepEqual(eventSeason("career",seed,1,[[b,a]]),first);
  assert.deepEqual(eventSeason("career",seed,1,[[a,b]],first.events),first);
  assert.equal(eventSeason("career",seed,1,[[{...a,champion:true}]]).events,undefined);
  assert.equal(eventSeason("career",seed,1,[[a]],undefined,"off").events,undefined);
  assert.equal(eventSeason("career",seed,1,[[a]],undefined,"full",true).events,undefined);
  assert.equal(eventSeason("career",seed,1,[[a]],undefined,"funding").events?.starts[0]?.[2],"takeover");
  assert.ok(!eventSeason("world",seed,1,[[a]]).changes.has(a.id));
  const other = evidence({ ordinary:[62,78,61], breakthrough:true });
  const news = eventSeason("career",seedFor("investment",2),1,[[other]]);
  assert.deepEqual(news.events,{version:1, starts:[[23,2,"investment",1]], breakthroughs:[[23,1]]});
  assert.deepEqual(news.changes.get(23),[62,78,62]);
  assert.equal(eventSeason("career",seedFor("generation",2),1,[[a]],undefined,"funding").events,undefined);
});

test("cooldowns, withdrawal window, skipped seasons and active installments follow the calendar", () => {
  const saved: ClubEvents = {version:1,starts:[[23,2,"takeover"]]};
  const run = (kind: ClubEvent, year: number, events: ClubEvents | undefined = saved) =>
    eventSeason("career",seedFor(kind,year),year-1,[[evidence({move:"down"})]],events);
  assert.ok(activeEvent(saved,23,5));
  assert.ok(!activeEvent(saved,23,6));
  assert.deepEqual(run("crisis",4).changes.get(23),[66,48,61]);
  assert.equal(eventSeason("career",7,3,[[evidence({move:"out"})]],saved).changes.size,0);
  assert.deepEqual(run("crisis",5).changes.get(23),[66,48,60]);
  for (const year of [6,7,8]) assert.equal(run("crisis",year).changes.size,0);
  for (const year of [9,10,11]) assert.deepEqual(run("withdrawal",year).changes.get(23),[65.75,48,57]);
  assert.equal(run("withdrawal",12).changes.size,0);
  assert.equal(run("withdrawal",9,{version:1,starts:[]}).changes.size,0);
  assert.equal(run("takeover",11).changes.size,0);
  assert.ok(run("takeover",12).changes.has(23));
  const bad: ClubEvents = {version:1,starts:[[23,2,"crisis"]]};
  assert.equal(run("instability",9,bad).changes.size,0);
  assert.ok(run("instability",10,bad).changes.has(23));
});

test("bad optional event data never replays history or duplicates effects", () => {
  assert.equal(readEvents(undefined,8),undefined);
  const bad = JSON.parse('{"version":1,"starts":[null,[23,2,"crisis"],[23,2,"crisis"],[23,4,"project"],[23,6,"bogus"],[23,12,"project"]],"breakthroughs":[[23,3],[23,3],null]}');
  const clean = readEvents(bad,8);
  assert.deepEqual(clean,{version:1,starts:[[23,2,"crisis"]],breakthroughs:[[23,3]]});
  assert.equal(readEvents(clean,8),clean);
  assert.equal(readEvents({...bad,version:2},8),undefined);
});
