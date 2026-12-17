/** Single-club counterfactuals against a fixed field. Only the finishes are prescribed. */
import { evolve, expectations, momentum, starting, type Attributes } from "../src/engine/clubEvolution.ts";
import { buildCareerData } from "../src/lib/career/buildData.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { continentalPlaces } from "../src/engine/continentalSlots.ts";

const data = parseCareerData(buildCareerData(),"audit");
const start = (id: number) => {
  const c = data.club.get(id)!;
  return starting(c.q,c.heritage*100,c.live);
};
const club = (name:string) => [...data.club.values()].find(c=>c.name===name)!.id;

function scenario(name: string, code: string, finishes: number[], initial?: Attributes, rounds?: number[]) {
  const league = data.league.get(code)!;
  const id = initial ? -1 : club(name);
  const opponents = league.clubs.filter(other=>other!==id).slice(0,league.clubs.length-1);
  let attrs = initial ?? start(id);
  const path = [attrs];
  let delta = 0;
  for (let i=0; i<20; i++) {
    const place=finishes[i] ?? finishes.at(-1)!;
    const q = (other:number) => other===id ? attrs[0] : start(other)[0];
    const expected=expectations([...opponents,id],q,league.down,continentalPlaces(code)).get(id)!;
    const round=rounds?.[i] ?? rounds?.at(-1);
    if (round) expected.continental = Math.exp(Math.min(0,(attrs[0]-87)/6));
    const next=evolve(attrs,{
      expected, tier:league.tier, teams:league.clubs.length, lower:false, place, champion:place===1,
      poorYears:place===16 ? Math.min(4,i) : 0,
      continental:round ? {name:code==="SPFL" ? "Champions League" : "Libertadores",round} : undefined,
    },momentum([delta]));
    delta=next[0]-attrs[0];
    attrs=next;
    if ([1,3,5,10,15,20].includes(i+1)) path.push(attrs);
  }
  console.log(name,path.map(a=>a.join("/")).join("  "));
}
console.log("Overall/Reputation/Resources at opening and years 1, 3, 5, 10, 15, 20");
scenario("Sport second","BSA",[2],[65,47,58]);
scenario("Sport second to fourth","BSA",Array.from({length:20},(_,i)=>2+i%3),[65,47,58]);
scenario("Sport three titles then tenth","BSA",[1,3,1,2,1,10],[65,47,58]);
scenario("Sport domestic and continental","BSA",[1,3,1,2,1],[65,47,58],[0,8,4,2,1,4,1,2,1,4,1,2,1,4,1,2,1,4,1,2]);
scenario("Sport (target)","BSA",[1,3,1,2,1],[65,47,58]);
scenario("Sport","BSA",[1,3,1,2,1]);
scenario("Flamengo (target)","BSA",[16],[82,99,85]);
scenario("Flamengo","BSA",[16]);
scenario("Man City","PL",[16]);
scenario("Brighton","PL",[4,3,2,1,2,1,1,2,1,1,2,1]);
scenario("Bournemouth","PL",[1,10]);
scenario("Celtic","SPFL",[1],undefined,[16]);
scenario("Small domestic","PER",[1],[59,15,46]);
scenario("Small international","PER",[1],[59,15,46],[16,16,8,8,4,4,2,2,1,4,1,2,1,2,1]);
