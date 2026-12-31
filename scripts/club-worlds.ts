/** Replay My World with a local start pack or the generated sample. */
import { readFileSync } from "node:fs";
import { createWorld, simulateOfflineSeason, WORLD_COUNTRIES, type StartPack } from "../src/lib/myWorld.ts";
import { worldStartPack } from "../src/lib/myWorldStart.ts";
import { COUNTRY_LEAGUES } from "../src/lib/worldCountries.ts";
import { worldClubQualities } from "../src/lib/worldQuality.ts";
import { balanceSeeds, checkTitleBalance, checkTitles, eventMode } from "./title-balance.ts";
import { buildCareerData, careerDataVersion } from "../src/lib/career/buildData.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { registryId } from "../src/lib/clubRegistry.ts";

if (checkTitles && !process.argv[2]) throw new Error("CHECK_TITLES requires a real start pack for all six countries");
process.env.FOOTSIMU_SAMPLE_DATA="1";
const pack: StartPack = process.argv[2] ? JSON.parse(readFileSync(process.argv[2],"utf8")) : await worldStartPack();
const histories: number[][] = [];
const body = buildCareerData();
const data = parseCareerData(body,careerDataVersion(body));
const byId = new Map([...data.club.values()].map(c=>[c.canonical,c]));
// Sample teams recycle provider IDs. Only actual clubs can use the real priors.
if (process.argv[2]) {
  pack.dataset = data.version;
  pack.seeds = {};
  pack.heritage = {};
  for (const league of pack.leagues) for (const team of league.teams) {
    const club = byId.get(registryId(league.code,team.id));
    if (!club) continue;
    pack.seeds[team.id]=[club.q,club.live ?? 0];
    pack.heritage[team.id]=club.heritage*100;
  }
}
const mean = (xs: number[]) => +(xs.reduce((s,x)=>s+x,0)/xs.length).toFixed(2);
for (const seed of checkTitles ? balanceSeeds : [7,42,107]) {
  let world=createWorld(pack,{league:"PL",club:pack.leagues.find(l=>l.code==="PL")!.teams[0]!.id,countries:WORLD_COUNTRIES},seed,new Date(0));
  let elapsed=0;
  for(let year=1;year<=(checkTitles ? 50 : 100);year++){
    const start=performance.now();
    world=simulateOfflineSeason(world,eventMode);
    elapsed+=performance.now()-start;
    if (![10,30,50,100].includes(year)) continue;
    const q=worldClubQualities({divisions:world.divisions,ratings:world.levels});
    const attrs=[...q.keys()].map(id=>world.evolution!.clubs[id]!);
    const winners=WORLD_COUNTRIES.map(country=>world.winners!.filter(w=>w.code===COUNTRY_LEAGUES[country][0]).map(w=>w.top[0]![0]));
    // Count both Argentine titles, including when the same club wins both.
    if (checkTitles && year === 50) histories.push(...winners);
    const n=JSON.stringify(world).length;
    const old=JSON.stringify(world,(key,value)=>key==="progress" || key==="evolution" ? undefined : value).length;
    console.log(seed,year,JSON.stringify({overall:mean([...q.values()]),rep:mean(attrs.map(a=>a[0])),resources:mean(attrs.map(a=>a[1])),
      champions:mean(winners.map(ids=>new Set(ids).size)),starts:world.evolution!.events?.starts.filter(e=>e[1]<=year).length ?? 0,size:n,added:n-old,ms:Math.round(elapsed/year)}));
  }
}
if (checkTitles) checkTitleBalance("My World", histories);
