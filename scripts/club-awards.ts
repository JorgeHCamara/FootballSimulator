/** Offline review only. Supply a checkout of c53bf95 as the first argument
 * to compare both probability outputs directly with PR #366. */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildCareerData, careerDataVersion } from "../src/lib/career/buildData.ts";
import { newCareer } from "../src/lib/career/game.ts";
import { careerDataForSave } from "../src/lib/career/evolution.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { nations } from "../src/lib/career/national.ts";
import { tournament } from "../src/lib/career/tournaments.ts";
import { worldAwardChances, continentalZones, worldAwards } from "../src/lib/career/competitions.ts";
import { contention } from "../src/engine/clubEvolution.ts";
import type { SeasonRecord } from "../src/lib/career/game.ts";

const body = buildCareerData();
const raw = parseCareerData(body, careerDataVersion(body));
const state = newCareer(raw,{name:"",position:"ST",number:9,country:"England",seed:42,speed:"intense",foot:"right"});
const data = careerDataForSave(raw,state);
const reference = process.argv[2] ? (await import(pathToFileURL(resolve(process.argv[2],"src/lib/career/competitions.ts")).href)).worldAwardChances : undefined;
function example(club: number, league: string, ovr: number, title: boolean, continental: boolean, round=0) {
  const name = continentalZones(league)[0]?.name ?? "Champions League";
  return { club, league, ovr, age:24, title, place:title ? 1 : 3, performance:0.8, minutes:29 / data.league.get(league)!.games,
    apps:34, goals:36, assists:16, cleanSheets:0, leagueStats:{apps:29,goals:31,assists:14,cleanSheets:0},
    cups:[{name,winner:continental ? club : -1,games:[],apps:5,goals:5,assists:2,cleanSheets:0,topScorer:false}],
    tournament:round ? {cup:"world",year:2034,winner:"BR",won:round===1,apps:6,goals:5,assists:2,cleanSheets:0,
      games:[{opponent:"ES",round:Math.max(round,2),gf:1,ga:0}]} : undefined,
    loan:false, promoted:false, relegated:false, value:0, captain:false, table:[[club,data.league.get(league)!.games,0,0,0,0,0]],
  } satisfies SeasonRecord;
}

// Invert the existing expectation formula using an ephemeral form input.
// Nothing on this path is imported into the game.
function preview(s: SeasonRecord, candidate: number) {
  const c = data.club.get(s.club)!;
  const strength = (c.c - data.league.get(s.league)!.tier * Math.log(0.85)) / 0.3;
  const opening = c.league === s.league && c.odds !== undefined ? Math.sqrt(Math.min(1,c.odds/25)) : strength;
  const form = 0.3 * (candidate - (2*opening + strength)/3);
  return worldAwardChances({...data,recentForm:new Map([[s.club,form]])},"ST",s);
}
let checks=0;
for (const c of data.club.values()) {
  const country = data.league.get(c.league)!.country;
  const top = data.leagues.find(l=>l.country===country && !l.up)!;
  for (let ovr=76;ovr<=99;ovr++) for (const round of [0,32,16,8,4,2,1]) {
    const s = example(c.id,top.code,ovr,true,true,round);
    const live = worldAwardChances(data,"ST",s);
    assert.deepEqual(live,preview(s,0));
    assert.deepEqual(live,preview(s,1));
    if (reference) assert.deepEqual(live,reference(raw,"ST",s));
    checks++;
  }
}
console.log({checks,reference:!!reference});
const q = (id:number) => state.evolution!.clubs[id]![0];
const percent = (x:number) => +(100*x).toFixed(3);
for (const name of ["Man City","Brighton","Bournemouth","Celtic","Benfica","Flamengo","Botafogo","Sport"]) {
  const c = [...data.club.values()].find(c=>c.name===name)!;
  const league = name === "Sport" ? "BSA" : c.league;
  const cup = league==="BSA" ? "Libertadores" : "Champions League";
  // Counterfactual entry. Fill other berths from the strongest eligible
  // squads, replacing the last qualifier where necessary.
  const entrants = (ids:number[], n:number) => [c.id,...ids.filter(id=>id!==c.id)].slice(0,n);
  const teams = data.league.get(league)!.clubs;
  const field = data.leagues.flatMap(l=>{
    const zone=continentalZones(l.code).find(z=>z.name===cup);
    return !zone ? [] : l.code===league ? entrants(l.clubs,zone.to) : l.clubs.slice(0,zone.to);
  });
  const domestic = contention(entrants(teams,teams.length),q).get(c.id)!;
  const international = contention(field,q,cup).get(c.id)!;
  const rows = [[true,false],[false,true],[true,true],[false,false]].map(([title,won])=>{
    const s=example(c.id,league,92,!!title,!!won);
    const live=worldAwardChances(data,"ST",s);
    if (reference) assert.deepEqual(live,reference(data,"ST",s));
    const alt=preview(s,won ? international : domestic);
    const old = worldAwardChances(raw,"ST",s);
    return [old.fifa,live.fifa,alt.fifa,old.ballon,live.ballon,alt.ballon].map(percent).join("/");
  });
  console.log(name,percent(domestic),percent(international),...rows);
}

const setup = { ...state.setup, country:"Brazil" };
for (const country of Object.keys(nations)) for (let seed=1;seed<=100;seed++) {
  const scenario = { ...setup,country,seed };
  const cup = tournament(scenario,24,92,true);
  assert.deepEqual(cup,tournament(scenario,24,92,true));
  if (cup) assert.equal(cup.cup,"world");
}
const finals = [1705,924,529,1228,5119,3136].map(seed => tournament({...setup,seed},24,92,true)!);
assert.deepEqual(finals.map(t=>t.won ? 1 : t.games.at(-1)!.round),[32,16,8,4,2,1]);
let maxError = 0;
let scenarios = 0;
for (const name of ["Man City","Brighton","Bournemouth","Botafogo"]) {
  const c = [...data.club.values()].find(c=>c.name===name)!;
  const examples = [false,true].flatMap(title=>[false,true].map(won=>example(c.id,c.league,92,title,won)));
  const votes: SeasonRecord[] = [...examples,...finals.map(tournament=>({...examples[0]!,tournament}))];
  for (const s of votes) {
    scenarios++;
    const p = worldAwardChances(data,"ST",s);
    if (reference) assert.deepEqual(p,reference(data,"ST",s));
    let fifa=0, ballon=0;
    for(let seed=1;seed<=100000;seed++){
      setup.seed=seed;
      for (const vote of worldAwards(data,setup,s)) {
        if (vote.kind==="ballon") ballon++;
        if (vote.kind==="fifa") fifa++;
      }
    }
    maxError=Math.max(maxError,Math.abs(fifa/100000-p.fifa),Math.abs(ballon/100000-p.ballon));
  }
}
assert.ok(maxError<0.006);
console.log("seeded voting",scenarios*100000,"max deviation in percentage points",percent(maxError));
for (const league of data.leagues) {
  const s = {...example(league.clubs[0]!,league.code,84,false,false),
    age:23, place:5, performance:1, minutes:32/league.games, apps:34, goals:22, assists:12,
    leagueStats:{apps:32,goals:20,assists:12,cleanSheets:0}, cups:[]};
  assert.deepEqual(worldAwardChances(data,"ST",s),{ballon:0,fifa:0});
  for (let seed=1;seed<=10000;seed++) {
    setup.seed=seed;
    assert.equal(worldAwards(data,setup,s).length,0);
  }
}
console.log("trophyless 84: zero awards",data.leagues.length*10000,"votes");
