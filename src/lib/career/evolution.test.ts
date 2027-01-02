import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { careerDataForSave, seasonExpectations, type Runs } from "./evolution.ts";
import { newCareer, choose, seasons } from "./game.ts";
import { knockout, qualifiers, worldAwardChances } from "./competitions.ts";
import { reconcile } from "./storage.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const start = () => newCareer(data,{ name:"Test",number:9,foot:"right",position:"ST",country:"England",speed:"intense",seed:42 });

test("separate timelines, immutable opening data, exactly one update per completed table", () => {
  const a = start();
  const b = start();
  const next = choose(data,a,0);
  assert.deepEqual(a,b);
  assert.notEqual(a.evolution?.clubs,b.evolution?.clubs);
  assert.equal(next.evolution!.seasons,1);
  assert.equal(Object.keys(next.evolution!.clubs).length,data.club.size);
  for (const [id,c] of data.club) {
    const [q,rep,cash] = next.evolution!.clubs[id]!;
    const [old,standing,budget] = a.evolution!.clubs[id]!;
    assert.ok(Math.abs(q-old)<=5.001 && Math.abs(rep-standing)<=5.001 && Math.abs(cash-budget)<=4.001);
    assert.ok(Math.abs(old-c.q-(c.live ?? 0))<0.01);
  }
  assert.deepEqual(next,choose(data,JSON.parse(JSON.stringify(a)),0));
  assert.equal(data.evolution,undefined);
});

test("a ratings refresh preserves squad, style, offers and history. Legacy migration is idempotent", () => {
  const state = choose(data,start(),0);
  const before = structuredClone(state);
  const changed = parseCareerData(body,"next");
  for (const c of changed.club.values()) Object.assign(c,{ q:50, live:-2, heritage:0, attack:0.4, odds:0 });
  const resumed = reconcile(changed,state);
  assert.deepEqual(resumed.evolution,state.evolution);
  assert.deepEqual(resumed.rosters,state.rosters);
  assert.deepEqual(resumed.decision,state.decision);
  assert.deepEqual(resumed.blocks,state.blocks);
  const snapshot = (d: typeof data) => [...careerDataForSave(d,state).club.values()].map(c=>[c.attack,c.defence,c.q,c.heritage,c.odds]);
  assert.deepEqual(snapshot(data),snapshot(changed));
  assert.deepEqual(state,before);
  delete before.evolution;
  const migrated = reconcile(changed,before);
  assert.equal(migrated.evolution!.clubs[before.blocks[0]!.club]![0],before.blocks[0]!.q);
  assert.deepEqual(migrated.blocks,before.blocks);
  assert.deepEqual(reconcile(changed,structuredClone(migrated)),migrated);
});

test("continental fields are exclusive and one seeded bracket serves all participants", () => {
  const first = choose(data,start(),0);
  const previous = seasons(first)[0]!;
  assert.equal(previous.continentalWinners,undefined);
  const fields = qualifiers(previous);
  const ids = [...fields.values()].flat();
  assert.equal(new Set(ids).size,ids.length);
  const clubs = careerDataForSave(data,first);
  const baseline = seasonExpectations(clubs,fields);
  const decision = first.decision!.options.findIndex(o=>o.kind==="stay" || o.kind==="decline");
  const second = choose(data,first,Math.max(0,decision));
  const record = seasons(second).at(-1)!;
  assert.equal(record.age,previous.age+1);
  const runs: Runs = new Map();
  for (const [name,entrants] of fields) {
    const player = {...record, club:entrants[0]!,minutes:1};
    const simulated = knockout(clubs,first,player,name,entrants,runs);
    assert.equal(simulated.winner,record.continentalWinners![name]);
    for (const id of entrants) {
      assert.ok(baseline.get(id)!.continental !== undefined);
      assert.equal(runs.get(id)!.name,name);
    }
    const actual = record.cups?.filter(c=>c.name===name) ?? [];
    assert.equal(actual.length,Number(entrants.includes(record.club)));
    if (actual.length) assert.equal(actual[0]!.winner,simulated.winner);
  }
  assert.equal(runs.size,ids.length);
  assert.equal([...runs.values()].filter(r=>r.round===1).length,5);
});

test("resources do not enter voting", () => {
  const state = choose(data,start(),0);
  const s = {...seasons(state)[0]!, club:382, league:"PL", title:true, minutes:0.9, ovr:90, performance:1,
    apps:34, goals:34, assists:18, leagueStats:{apps:34,goals:34,assists:18,cleanSheets:0}};
  const votes = () => worldAwardChances(careerDataForSave(data,state),"ST",s);
  const before = votes();
  assert.ok(before.ballon>0);
  state.evolution!.clubs[s.club]![2] = 1;
  assert.deepEqual(votes(),before);
});

for (const division of ["EL2", "EL1"]) test(`replacing a League Two club now in ${division} preserves other divisions, including a promotion in Brazil`, () => {
  const state = choose(data, start(), 0);
  const original = structuredClone(state);
  const promoted = state.rosters!.BSA!.find(id => data.club.get(id)!.league === "BSB")!;
  assert.ok(promoted);
  const occupied = new Set([state.club, state.parent, ...state.decision!.options.map(o => o.kind === "club" ? o.club : null)]);
  // Even a club that has since been promoted leaves a vacancy in its simulated division.
  const removed = state.rosters![division]!.find(id => data.club.get(id)!.league === "EL2" && !occupied.has(id))!;
  assert.ok(removed);
  const added = 999999;
  const updated = parseCareerData(body.replace(new RegExp("^" + removed + "\\|", "m"), added + "|"), "replacement");
  const migrated = reconcile(updated, state);
  assert.ok(migrated.rosters?.BSA?.includes(promoted));
  for (const [code, ids] of Object.entries(state.rosters!)) {
    assert.deepEqual(migrated.rosters![code], ids.map(id => id === removed ? added : id), code);
    for (const id of ids) if (id !== removed) assert.deepEqual(migrated.evolution!.clubs[id], state.evolution!.clubs[id]);
  }
  assert.ok(migrated.evolution!.clubs[added]);
  assert.deepEqual(state, original);
  assert.deepEqual(migrated, { ...original, data: updated.version, rosters: migrated.rosters, evolution: migrated.evolution });
  assert.deepEqual(reconcile(updated, structuredClone(migrated)), migrated);
  assert.doesNotThrow(() => choose(updated, migrated, 0));
});

test("Career reports quota and access failures without destroying the last good save", async (t) => {
  const { saveCareer, loadCareer } = await import("./save.ts");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  let raw: string | null = null;
  let blocked = false;
  let full = false;
  const store = {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      if (full) throw new DOMException("Full", "QuotaExceededError");
      raw = value;
    },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() {
    if (blocked) throw new DOMException("Blocked", "SecurityError");
    return store;
  } });
  const original = start();
  const next = choose(data, original, 0);
  assert.equal(saveCareer(original), true);
  const bytes = raw;
  full = true;
  assert.equal(saveCareer(next), false);
  assert.equal(raw, bytes);
  full = false;
  blocked = true;
  assert.equal(loadCareer(), null);
  assert.equal(saveCareer(next), false);
  blocked = false;
  assert.equal(saveCareer(next, true), false);
  assert.equal(raw, bytes);
  assert.ok(saveCareer(next));
  assert.equal(loadCareer()!.age, next.age);
});

test("club events survive a data refresh and a retirement never starts another project", () => {
  let state = choose(data, start(), 0);
  assert.ok(state.evolution!.events!.starts.length);
  const refreshed = parseCareerData(body, "refreshed");
  const restored = reconcile(refreshed, JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored.evolution, state.evolution);
  assert.deepEqual(restored.decision, state.decision);
  assert.deepEqual(reconcile(refreshed, structuredClone(restored)), restored);
  const legacy = structuredClone(state);
  delete legacy.evolution!.events;
  assert.equal(reconcile(refreshed, legacy).evolution!.events, undefined);
  while (!state.retired) {
    const i = state.decision!.options.findIndex(o => o.kind !== "retire");
    state = choose(data, state, i);
  }
  const last = state.evolution!.seasons;
  assert.equal(seasons(state).at(-1)!.age, 40);
  assert.ok(state.evolution!.events!.starts.every(e => e[1] <= last));
});
