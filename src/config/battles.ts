import type { FlagCode } from "./leagues.ts";
import { COUNTRY_NAMES } from "./pollList.ts";
import type { PollState } from "./polls.ts";

export type Side = { id: number; name: string; color: string };
type Pair = readonly [Side, Side];
type ClubBattle = {
  kind?: "clubs";
  id: string;
  country: FlagCode;
  clubs: Pair;
};
export type PlayerBattle = {
  kind: "players";
  id: string;
  country: keyof typeof COUNTRY_NAMES;
  nation: (typeof COUNTRY_NAMES)[keyof typeof COUNTRY_NAMES];
  players: Pair;
  artwork: string;
  mobileArtwork: string;
  captainYears?: readonly [number, number];
};
export type Battle = ClubBattle | PlayerBattle;

export function battleSides(battle: Battle): Pair {
  return battle.kind === "players" ? battle.players : battle.clubs;
}

export function battleName(battle: Battle) {
  const [a, b] = battleSides(battle);
  return `${a.name} vs ${b.name}`;
}

export function battleArtwork(battle: Battle, size: "full" | "small" = "full") {
  if (battle.kind === "players") return battle.artwork;
  return `/battles/terraces/${battle.id}${size === "small" ? "-small" : ""}.webp`;
}

// Club registry IDs, in ballot order. Localized labels never enter vote keys.
const madrid = { id: 86, name: "Real Madrid", color: "#dacdff" };
const flamengo = { id: 819, name: "Flamengo", color: "#ff3033" };
const corinthians = { id: 874, name: "Corinthians", color: "#e2e7f0" };
// Keep the on-disk order stable. Append new matchups at the end, even midweek.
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
  playerBattle("ronaldinho-vs-ronaldo", "br", "brazil-legends", [
    { id: 10, name: "Ronaldinho", color: "#ffda31" },
    { id: 9, name: "Ronaldo", color: "#438aff" },
  ]),
  playerBattle("beckenbauer-vs-matthaus", "de", "germany-legends", [
    { id: 1, name: "Franz Beckenbauer", color: "#ffca50" },
    { id: 2, name: "Lothar Matthäus", color: "#ff4850" },
  ], [1974, 1990]),
  playerBattle("xavi-vs-iniesta", "es", "spain-legends", [
    { id: 8, name: "Xavi", color: "#ffce30" },
    { id: 6, name: "Iniesta", color: "#ff4641" },
  ]),
];

// A player's category comes from the national side the poll is about.
// Choice IDs are stable within a poll and never used to look up a club badge.
function playerBattle(id: string, country: PlayerBattle["country"], art: string, players: Pair, captainYears?: PlayerBattle["captainYears"]): PlayerBattle {
  return {
    kind: "players", id, country, nation: COUNTRY_NAMES[country], players,
    artwork: `/battles/${art}.webp`, mobileArtwork: `/battles/${art}-mobile.webp`, captainYears,
  };
}

// Each section has a weekly spotlight. Never reorder the stored ballot list.
export const CLUB_BATTLES = BATTLES.filter(b => b.kind !== "players");
export const PLAYER_BATTLES = BATTLES.filter(b => b.kind === "players");
export const BATTLE_SECTIONS = { players: PLAYER_BATTLES, clubs: CLUB_BATTLES };
export type BattleSection = keyof typeof BATTLE_SECTIONS;

const start = Date.UTC(2026, 11, 28); // First Monday of the rotation.
const weekMs = 7 * 86400_000;
export function battleWeek(now = Date.now()) {
  return Math.floor((now - start) / weekMs);
}
export function weekDeadline(week: number) {
  return start + (week + 1) * weekMs;
}

export type BattleRound = { week: number; deadline: number; opened: number };

// The legends launch extends the open round once. Keep its original ID (the
// vote namespace) and opening time. Later rounds last exactly seven days.
export function battleRound(activated: number, now = Date.now()): BattleRound {
  const elapsed = Math.max(0, Math.floor((now - activated) / weekMs));
  const week = battleWeek(activated) + elapsed;
  return {
    week,
    opened: elapsed === 0 ? weekDeadline(week - 1) : activated + elapsed * weekMs,
    deadline: activated + (elapsed + 1) * weekMs,
  };
}
export function featuredBattle(week: number, section: BattleSection) {
  const rotation = BATTLE_SECTIONS[section];
  const n = rotation.length;
  return rotation[((week % n) + n) % n]!;
}

/** Round only once so the displayed percentages always add up to 100%. */
export function battleShares(battle: Battle, state: PollState): [number, number] {
  if (!state.total) return [0, 0];
  const tenths = Math.round((state.counts?.[battleSides(battle)[0].id] ?? 0) * 1000 / state.total);
  return [tenths / 1000, (1000 - tenths) / 1000];
}
