// FootSimu Career's balance report (issue #267): each league's average level and its clubs' levels on the players'
// scale (Q, 48-88), from the career data file as it would be built now (src/lib/career/buildData.ts), then careers
// played out: the peak rating by position and the apps of loyal and ambitious careers.
//
//   node scripts/career-balance.ts            leagues and careers
//   node scripts/career-balance.ts --clubs    every club's level too
import { buildCareerData, careerDataVersion } from "../src/lib/career/buildData.ts";
import { POSITIONS, type Position } from "../src/lib/career/constants.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { choose, newCareer, seasons, summary, type CareerState } from "../src/lib/career/game.ts";
import { CAREER_TIERS } from "../src/lib/career/leagueTiers.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const fmt = (x: number) => x.toFixed(1);

console.log("League levels (Q: 48 the weakest club, 88 the strongest), by average:");
const rows = data.leagues.map((l) => ({ l, qs: l.clubs.map((id) => data.club.get(id)!.q) })).sort((a, b) => avg(b.qs) - avg(a.qs));
for (const { l, qs } of rows)
  console.log(`  ${l.code.padEnd(5)} tier ${String(l.tier).padEnd(5)} ${CAREER_TIERS[l.code]!.source.padEnd(8)} avg ${fmt(avg(qs))}  top ${fmt(Math.max(...qs))}  bottom ${fmt(Math.min(...qs))}  (${qs.length} clubs)`);

console.log("\nThe 20 strongest clubs:");
const top = [...data.club.values()].sort((a, b) => b.q - a.q).slice(0, 20);
for (const c of top) console.log(`  ${fmt(c.q)}  ${c.name} (${c.league})`);
if (process.argv.includes("--clubs"))
  for (const l of data.leagues) console.log(`\n${l.code}: ${l.clubs.map((id) => `${data.club.get(id)!.name} ${fmt(data.club.get(id)!.q)}`).join(", ")}`);

/** A career played with a policy: which option of each decision. */
function play(seed: number, position: Position, policy: (state: CareerState) => number): CareerState {
  let state = newCareer(data, { name: "", number: 9, foot: "right", country: "England", position, speed: "intense", seed });
  while (state.decision) state = choose(data, state, policy(state));
  return state;
}
/** Stays put: the middle academy, no loans, no moves, every event declined. */
const loyal = (s: CareerState) => {
  if (s.decision!.kind === "academy") return 1;
  const i = s.decision!.options.findIndex((o) => o.kind === "stay" || o.kind === "decline");
  return i >= 0 ? i : 0;
};
/** Always the strongest club on offer. */
const ambitious = (s: CareerState) => {
  const options = s.decision!.options;
  const q = (i: number) => (options[i]!.kind === "club" ? data.club.get((options[i] as { club: number }).club)!.q : -1);
  const best = options.reduce((b, _, i) => (q(i) > q(b) ? i : b), 0);
  return q(best) < 0 ? options.findIndex((o) => o.kind !== "retire") : best;
};

const N = 200;
console.log(`\nCareers (${N} seeds each, England, one season per decision, loyal: the middle academy, no moves, events declined): peak OVR and apps`);
for (const position of POSITIONS) {
  const peaks = Array.from({ length: N }, (_, i) => summary(play(i + 1, position, loyal)).peakOvr);
  console.log(`  ${position.padEnd(4)} peak OVR ${fmt(avg(peaks))}`);
}
const loyalApps = Array.from({ length: N }, (_, i) => summary(play(i + 1, "ST", loyal)).apps);
const ambitiousRuns = Array.from({ length: N }, (_, i) => summary(play(i + 1, "ST", ambitious)));
const ambitiousApps = ambitiousRuns.map((r) => r.apps);
const ambitiousGoals = ambitiousRuns.map((r) => r.goals);
const loyalGoals = Array.from({ length: N }, (_, i) => summary(play(i + 1, "ST", loyal)).goals);
console.log(`  ST loyal: ${fmt(avg(loyalApps))} apps, ${fmt(avg(loyalGoals))} goals; ambitious: ${fmt(avg(ambitiousApps))} apps, ${fmt(avg(ambitiousGoals))} goals`);
const lengths = Array.from({ length: 50 }, (_, i) => seasons(play(i + 1, "CM", loyal)).length);
console.log(`  seasons per career: ${fmt(avg(lengths))}`);
