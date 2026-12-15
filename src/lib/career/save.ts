import { CAREER_SAVE_VERSION } from "./constants.ts";
import type { CareerState } from "./game.ts";

/*
 * FootSimu Career's save (issue #267): the game's state in localStorage, with the save's version (another version
 * starts over) and the data file's (a career saved with an older file is carried over: storage.ts, reconcile). Only club
 * ids, final tables, league fixtures, the seed and the choices' results. Light on
 * purpose: the set-up reads it before the game's own code loads.
 */

export const SAVE_KEY = "footsimu-career";

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** A saved career, if there is one of this save version. */
export function loadCareer(): SavedCareer | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as unknown;
    if (!isRecord(state) || state.v !== CAREER_SAVE_VERSION || !isRecord(state.setup) || !Array.isArray(state.blocks)) return null;
    return state as unknown as SavedCareer;
  } catch {
    return null;
  }
}

/** Optional so older saves still resume without downloading the clubs on the start page. */
export type SavedCareer = CareerState & {
  preview?: { club: string; crest?: string; ovr: number; apps: number; goals: number; assists: number; titles: number; awards: number };
};

export function saveCareer(state: SavedCareer) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing or a full storage: the game goes on, unsaved.
  }
}

export function clearCareer() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Nothing saved to clear.
  }
}
