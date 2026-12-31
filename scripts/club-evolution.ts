/** Offline balance audit. No managed side, no synthetic league outcomes. */
import { balanceSeeds, checkTitleBalance, checkTitles, eventMode, concentration } from "./title-balance.ts";
import { buildCareerData, careerDataVersion } from "../src/lib/career/buildData.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { newCareer, type SeasonRecord } from "../src/lib/career/game.ts";
import { advanceDivisions, initialRosters, seasonData } from "../src/lib/career/divisions.ts";
import { careerDataForSave, developClubs, seasonExpectations, type Runs } from "../src/lib/career/evolution.ts";
import { qualifiers, knockout } from "../src/lib/career/competitions.ts";

const histories: number[][] = [];
const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const seeds = checkTitles ? balanceSeeds : [7,42,107,211,517,811,1009,2017];
const average = (xs: number[]) => xs.reduce((s,x) => s+x,0)/Math.max(1,xs.length);
const round = (x: number) => +x.toFixed(2);
const top = data.leagues.filter(l => !l.up);
const results = new Map<number, Record<string,number>[]>();
for (const seed of seeds) {
  const state = newCareer(data,{seed, name:"",country:"England",number:9,foot:"right",position:"ST",speed:"intense"});
  state.rosters = initialRosters(data,state);
  state.club = state.rosters.PL![0]!;
  const original = state.evolution!.clubs;
  const small = Object.keys(original).map(Number).filter(id => original[id]![1]<40);
  const giants = Object.keys(original).map(Number).filter(id => original[id]![1]>=85);
  const titles = new Map(top.map(l => [l.code, [] as number[]]));
  const cups = new Map<string, number[]>();
  const drops: {id:number; year:number; back?:number}[] = [];
  const recent: SeasonRecord[] = [];
  const places = new Map<number,number[]>();
  const contenders = new Set<number>();
  const fallen = new Set<number>();
  const competitive = new Set<number>();
  const escaped = new Set<number>();
  let elapsed = 0;
  for (let year=0;year<=(checkTitles ? 50 : 100);year++) {
    if (year) {
      const start = performance.now();
      const world = seasonData(careerDataForSave(data,state),state);
      const fields = qualifiers(recent.at(-1));
      const expected = seasonExpectations(world, fields);
      const runs: Runs = new Map();
      // No player league. advanceDivisions plays all 36 via the regular CPU path.
      const record = { age: year+15, club:-1, league:"", table:[] } as unknown as SeasonRecord;
      for (const [name, ids] of fields) {
        const winner = knockout(world,state,record,name,ids,runs).winner;
        if (!cups.has(name)) cups.set(name,[]);
        cups.get(name)!.push(winner);
      }
      advanceDivisions(world,state,record);
      developClubs(world,state,record,recent,expected,runs,eventMode);
      recent.push(record);
      if (recent.length > 12) recent.shift(); // Same window as topFlightHistory.
      elapsed += performance.now()-start;
      for (const archive of Object.values(record.leagues!)) {
        archive.table.forEach(([id],i) => {
          if (i < archive.table.length/4) competitive.add(id);
          if (i < archive.table.length/2) escaped.add(id);
        });
      }
      const here = new Set<number>();
      for (const l of top) {
        const table = record.leagues![l.code]!.table;
        titles.get(l.code)!.push(table[0]![0]);
        table.forEach(([id],i) => {
          here.add(id);
          if (i<3) {
            const years = [...places.get(id) ?? [],year].slice(-3);
            places.set(id,years);
            if (years.length===3 && year-years[0]!<5) contenders.add(id);
          }
          if (i>=table.length-l.down) drops.push({id,year});
        });
      }
      for (const d of drops) if (!d.back && d.year<year && here.has(d.id)) d.back=year;
      for (const id of giants) if (state.evolution!.clubs[id]![0] <= original[id]![0]-10) fallen.add(id);
    }
    if (checkTitles && year === 50) histories.push(...titles.values());
    if (![0,10,30,50,100].includes(year)) continue;
    const row: Record<string,number> = {};
    const clubs = state.evolution!.clubs;
    for (const [i,key] of ["O","R","$"].entries()) {
      const values = Object.values(clubs).map(r => r[i]!).sort((a,b) => a-b);
      row[key]=average(values);
      for (const p of [5,95,100]) row[key+p]=values[Math.floor((values.length-1)*p/100)]!;
    }
    for (const [label,group] of [["top",top],["strong",top.filter(l=>l.tier<=0.6)],["weak",top.filter(l=>l.tier>=1.5)]] as const) {
      row[label+"Q"]=average(group.flatMap(l => state.rosters![l.code]!.map(id=>clubs[id]![0])));
      if (!year) continue;
      const stats=group.map(l=>concentration(titles.get(l.code)!));
      row[label+"N"]=average(stats.map(s=>s.winners));
      row[label+"Share"]=average(stats.map(s=>s.share));
      row[label+"Run"]=Math.max(...stats.map(s=>s.longest));
    }
    if (year) {
      const eligible=drops.filter(d=>d.year<=year-5);
      row.recovery=100*eligible.filter(d=>d.back && d.back-d.year<=5).length/eligible.length;
      row.newcomers=100*small.filter(id=>contenders.has(id)).length/small.length;
      row.fallen=100*fallen.size/giants.length;
      for (const name of ["Champions League","Libertadores"]) {
        const stats=concentration(cups.get(name)!);
        row[name]=stats.winners;
        row[name+"Share"]=stats.share;
      }
      row.monopoly=[...titles.values()].filter(ids=>new Set(ids.slice(-10)).size===1).length;
      row.neverTopQuarter = 100*(data.club.size-competitive.size)/data.club.size;
      row.alwaysBottomHalf = 100*(data.club.size-escaped.size)/data.club.size;
      row.ms=elapsed/year;
    }
    row.starts=state.evolution!.events?.starts.filter(e=>e[1]<=year).length ?? 0;
    row.bytes=JSON.stringify(state.evolution).length;
    if (!results.has(year)) results.set(year,[]);
    results.get(year)!.push(row);
  }
}
for (const [year,rows] of results) {
  console.log(year,JSON.stringify(Object.fromEntries(Object.keys(rows[0]!).map(key => {
    const values=rows.map(r=>r[key]!);
    return [key,round(key.endsWith("Run") || key.endsWith("100") ? Math.max(...values) : average(values))];
  }))));
}
if (checkTitles) checkTitleBalance("Career", histories);
