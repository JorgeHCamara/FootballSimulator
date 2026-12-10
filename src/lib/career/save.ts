import { CAREER_SAVE_VERSION } from "./constants.ts";
import type { CareerState } from "./game.ts";

/*
 * FootSimu Career's save (issue #267): the game's state in localStorage, with the save's version (another version
 * starts over) and the data file's (a career saved with an older file is carried over: storage.ts, reconcile). Only club
 * ids, each season's final table (ids with P W D L GF GA), the seed and the choices' results: no match results. Light on
 * purpose: the set-up reads it before the game's own code loads.
 */

export const SAVE_KEY = "footsimu-career";

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** A saved career, if there is one of this save version. */
export function loadCareer(): CareerState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as unknown;
    if (!isRecord(state) || state.v !== CAREER_SAVE_VERSION || !isRecord(state.setup) || !Array.isArray(state.blocks)) return null;
    return state as unknown as CareerState;
  } catch {
    return null;
  }
}

export function saveCareer(state: CareerState) {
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
