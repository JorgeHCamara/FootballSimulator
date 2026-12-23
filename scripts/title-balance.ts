import assert from "node:assert/strict";

// Opt in to the longer paired panel. Keep the usual 100-season audits available.
const panels = {
  "1": [350001, 607],
  final: [3950021, 4001],
  events: [6710003, 4787],
  phase4: [183400021, 9199],
  leader: [512700019, 9323],
} as const;
const panel = process.env.CHECK_TITLES ?? "";
export const eventMode = process.env.CLUB_EVENTS === "off" ? "off" : "full";
export const checkTitles = Object.hasOwn(panels, panel);
const [first, step] = checkTitles ? panels[panel as keyof typeof panels] : panels["1"];
export const balanceSeeds = Array.from({ length: 100 }, (_, i) => first + i * step);

export function concentration(titles: readonly number[]) {
  const count = new Map<number, number>();
  let run = 0, longest = 0;
  titles.forEach((id, i) => {
    count.set(id, (count.get(id) ?? 0) + 1);
    run = titles[i - 1] === id ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return { winners: count.size, share: 100 * Math.max(...count.values()) / titles.length, longest };
}

/** One observation per top division per save. These limits apply only to
 * the offline 50-season panel. Never change a match or force a new winner. */
export function checkTitleBalance(mode: "Career" | "My World", histories: number[][]) {
  assert.equal(histories.length, balanceSeeds.length * (mode === "Career" ? 24 : 6));
  const splitSeasons = mode === "My World" ? balanceSeeds.length : 0;
  assert.equal(histories.filter(ids => ids.length === 100).length, splitSeasons);
  assert.equal(histories.filter(ids => ids.length === 50).length, histories.length - splitSeasons);
  const stats = histories.map(concentration);
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const share = mean(stats.map(s => s.share));
  const winners = mean(stats.map(s => s.winners));
  const streaks = 100 * stats.filter(s => s.longest >= 20).length / stats.length;
  const sweeps = stats.filter(s => s.winners === 1).length;
  console.log(mode, { share, winners, streaks, sweeps });
  const [min, max, diversity] = mode === "Career" ? [36, 48, 6] as const : [37, 49, 7] as const;
  assert.ok(share >= min && share <= max, mode + " title share " + share);
  assert.ok(winners >= diversity, mode + " different champions " + winners);
  assert.ok(streaks < 5, mode + " percentage with 20 consecutive titles " + streaks);
  assert.equal(sweeps, 0, mode + " investigate complete sweeps");
}
