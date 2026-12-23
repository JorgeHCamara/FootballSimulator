import type { CupConfig } from "../config/cups.ts";
import type { Fixture } from "../engine/types.ts";
import type { CupDraw } from "./cupData.ts";
import { activeGame, type GameSource } from "./leagueRefresh.ts";

/*
 * When to check a cup against ESPN (refreshCups in src/lib/refreshRun.ts), the cup's counterpart of refreshPlan:
 * a cup's draw is kept a day (cupKeepSeconds), and the refresh job is what brings a new result or draw in. A cup is
 * checked on a run only while one of its games, judging by the cached draw, is near, under way or just over (the same
 * window as a league's, activeGame); in that case through the small scoreboard feed first (scoreboardVerdict), and its
 * season downloaded, on the same run, only when that differs or can't be read. Nothing is checked while no game is
 * near: a draw made, or a game moved, outside the window shows when the next window opens, or after the day the draw
 * is kept.
 */

/** Every game of a cup's draw so far (each tie's legs). */
export const cupGames = (draw: Pick<CupDraw, "real">): Fixture[] => draw.real.flatMap((tie) => tie.legs);

/** The cup's games as what the small feed is compared with (scoreboardVerdict). */
export const cupSource = (draw: Pick<CupDraw, "real">): GameSource => ({ fixtures: cupGames(draw) });

export type CupCheckWhy = "own-data" | "forced" | "cold" | "active" | "idle";

/**
 * Should the run check the cup now, and why: asked for by name or with full=1 ("forced"); a game near, under way or
 * just over ("active", the small feed first); else not ("idle"). "cold": the draw isn't cached, so there's nothing to
 * compare (the run keeps it instead, see refreshCups, #285).
 */
export function cupPlan(cached: Pick<CupDraw, "real"> | undefined, now: number, forced = false): { check: boolean; why: CupCheckWhy; scoreboardFirst?: boolean } {
  if (!cached) return { check: false, why: "cold" };
  if (forced) return { check: true, why: "forced" };
  if (activeGame(cupSource(cached), now)) return { check: true, why: "active", scoreboardFirst: true };
  return { check: false, why: "idle" };
}

/**
 * What a cup's pages show from its draw, as one string: each tie's round, clubs and games (kick-off, result and
 * shoot-out), the placeholder dates of the rounds not drawn yet, and the clubs in the draw.
 */
export function cupDrawVersion(draw: CupDraw): string {
  const score = (s: { home: number; away: number } | null | undefined) => (s ? `${s.home}-${s.away}` : "");
  const ties = draw.real.map((t) => `${t.round}:${t.homeId}v${t.awayId}[${t.legs.map((f) => `${f.id}@${f.utcDate}=${score(f.result)}/${score(f.penalties)}`).join(",")}]`).join(";");
  const dates = Object.entries(draw.roundDates).sort(([a], [b]) => a.localeCompare(b)).map(([round, date]) => `${round}@${date}`).join(",");
  const clubs = draw.teams.map((t) => t.id).sort((a, b) => a - b).join(",");
  return [draw.year, ties, dates, clubs].join("/");
}

/** Has the cup's draw or a result changed (ESPN's now against the cached one)? "unavailable": ESPN couldn't be read. */
export function cupChange(cached: CupDraw, fresh: CupDraw | undefined): "changed" | "unchanged" | "unavailable" {
  if (!fresh) return "unavailable";
  return cupDrawVersion(cached) === cupDrawVersion(fresh) ? "unchanged" : "changed";
}

/** The tag every entry that reads the cup's draw carries (cupData.ts, myWorldStart.ts). */
export const cupTag = (cup: Pick<CupConfig, "code">) => `cup:${cup.code}`;
