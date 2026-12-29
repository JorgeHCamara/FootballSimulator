import type { FlagCode } from "./leagues.ts";
import type { PollState } from "./polls.ts";

type Side = { id: number; name: string; color: string };
export type Battle = {
  id: string;
  country: FlagCode;
  clubs: readonly [Side, Side];
};

// Club registry IDs, in ballot order. Localized labels never enter vote keys.
const madrid = { id: 86, name: "Real Madrid", color: "#dacdff" };
const flamengo = { id: 819, name: "Flamengo", color: "#ff3033" };
const corinthians = { id: 874, name: "Corinthians", color: "#e2e7f0" };
export const BATTLES: readonly Battle[] = [
  { id: "el-clasico", country: "es", clubs: [
    madrid, { id: 83, name: "Barcelona", color: "#ff3f63" },
  ] },
  { id: "north-west-derby", country: "gb-eng", clubs: [
    { id: 360, name: "Man United", color: "#fe4236" }, { id: 364, name: "Liverpool", color: "#00cdc6" },
  ] },
  { id: "superclasico", country: "ar", clubs: [
    { id: 5, name: "Boca Juniors", color: "#217dff" }, { id: 16, name: "River Plate", color: "#ff4848" },
  ] },
  { id: "milan-derby", country: "it", clubs: [
    { id: 103, name: "AC Milan", color: "#fc4347" }, { id: 110, name: "Inter", color: "#4380ff" },
  ] },
  { id: "classico-do-povo", country: "br", clubs: [flamengo, corinthians] },
  { id: "london-derby", country: "gb-eng", clubs: [
    { id: 359, name: "Arsenal", color: "#ff384f" }, { id: 363, name: "Chelsea", color: "#317dfe" },
  ] },
  { id: "revierderby", country: "de", clubs: [
    { id: 124, name: "Dortmund", color: "#ffda29" }, { id: 133, name: "Schalke 04", color: "#398bff" },
  ] },
  { id: "derby-paulista", country: "br", clubs: [
    { id: 2029, name: "Palmeiras", color: "#19c580" }, corinthians,
  ] },
  { id: "grenal", country: "br", clubs: [
    { id: 6273, name: "Grêmio", color: "#43b6ff" }, { id: 1936, name: "Internacional", color: "#ff3848" },
  ] },
  { id: "classico-dos-milhoes", country: "br", clubs: [
    flamengo, { id: 3454, name: "Vasco", color: "#e2e7f0" },
  ] },
];

const start = Date.UTC(2026, 11, 28); // First Monday of the rotation.
const weekMs = 7 * 86400_000;
export function battleWeek(now = Date.now()) {
  return Math.floor((now - start) / weekMs);
}
export function weekDeadline(week: number) {
  return start + (week + 1) * weekMs;
}
export function featuredBattle(week: number) {
  return BATTLES[((week % BATTLES.length) + BATTLES.length) % BATTLES.length]!;
}

/** Round only once so the displayed percentages always add up to 100%. */
export function battleShares(battle: Battle, state: PollState): [number, number] {
  if (!state.total) return [0, 0];
  const tenths = Math.round((state.counts?.[battle.clubs[0].id] ?? 0) * 1000 / state.total);
  return [tenths / 1000, (1000 - tenths) / 1000];
}
