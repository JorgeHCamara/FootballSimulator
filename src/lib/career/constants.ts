/*
 * FootSimu Career (issue #267): every tuning number of the game, in one place. Strength is the clubs' level c (see
 * data.ts: 0.5(ln attack − ln defence) on the Premier League's scale), mapped onto the players' 0-99 scale as Q.
 */

/** The data file's format (a save from another format starts over). */
export const CAREER_DATA_FORMAT = 1;
/** The save's version (localStorage). */
export const CAREER_SAVE_VERSION = 1;

export { Q_MIN, Q_RANGE, TIER_FACTOR } from "../../engine/clubQuality.ts";
/** Club level bars (1-5): Q below each bound. */
export const STAR_BANDS = [55, 62, 69, 76] as const;

/** A career season's goals per game, home and away (the same in every league). */
export const AVG_HOME_GOALS = 1.5;
export const AVG_AWAY_GOALS = 1.2;
/** Each club's form for a season: attack and defence × e^N(0, this). */
export const SEASON_NOISE = 0.15;
/** Base log change at full participation, before squad depth and relative ability. */
export const FORM_IMPACT = 0.24;

/** Minutes: a logistic of (OVR − Q)/MINUTES_SCALE, within MINUTES_MIN..MINUTES_MAX, halved under YOUTH_AGE. */
export const MINUTES_SCALE = 4;
export const MINUTES_MIN = 0.03;
export const MINUTES_MAX = 0.95;
export const YOUTH_AGE = 18;
/** Roles by minutes: starter from STARTER, rotation from ROTATION, bench below. */
export const STARTER = 0.7;
export const ROTATION = 0.4;
/** A starter's share of the minutes (goals, assists and clean sheets scale with minutes / this). */
export const FULL_SHARE = 0.85;
/** Goals: × min(GOALS_CAP, e^(GOALS_SKILL·(OVR − Q))); assists the same with ASSISTS_CAP. */
export const GOALS_SKILL = 0.025;
export const GOALS_CAP = 1.6;
export const ASSISTS_CAP = 1.5;

/** Hidden potential: N(POTENTIAL_MEAN, POTENTIAL_SD), within POTENTIAL_MIN..POTENTIAL_MAX. */
export const POTENTIAL_MEAN = 74;
export const POTENTIAL_SD = 7;
export const POTENTIAL_MIN = 58;
export const POTENTIAL_MAX = 92;
/** After this age, regular minutes matter more for maintaining a place in the team. */
export const EARLY_CAREER_END = 24;
export const DEV_MINUTES = 1.2;
export const DEV_PIVOT = 0.28;
export const DEV_LEVEL = 0.6;
export const DEV_MIN = -6;
export const DEV_MAX = 8;
/** Typical share of league games ending in a clean sheet. */
export const CLEAN_SHEET_RATE = 0.27;
/** Market value: VALUE_BASE € × e^(VALUE_SKILL·(OVR − 50)) × the age's factor. */
export const VALUE_BASE = 100_000;
export const VALUE_SKILL = 0.17;
/** The age factor: up to each age (inclusive). */
export const VALUE_AGE: readonly (readonly [number, number])[] = [
  [21, 1.3],
  [24, 1.15],
  [27, 1],
  [29, 0.8],
  [31, 0.6],
  [33, 0.4],
  [99, 0.25],
];

/** Starts at 16, loans from 17, standard transfer windows from 20 (earlier for lower-division standouts), retirement from 34, ends by 40. */
export const START_AGE = 16;
/** Baseline for saves made before starting ratings varied. */
export const LEGACY_START_OVR = 50;
export const LOAN_AGE = 17;
/** Minimum extra share of minutes for an under-18 placement at equal selection age. */
export const YOUTH_LOAN_GAIN = 0.1;
export const LOAN_LAST = 20;
export const TRANSFER_AGE = 20;
/** A long signing or renewal blocks first-year bids except for forced sales and relegation. */
export const LONG_DEAL = 3;
/**
 * After LOAN_LAST and up to LOAN_SENIOR_LAST, a club loans out a player who hardly played for it last season (minutes
 * under LOAN_BENCH) or played badly (season form at most LOAN_FORM). Before, a youngster who didn't get much time
 * (minutes under ROTATION) is offered loans, from his first season on.
 */
export const LOAN_SENIOR_LAST = 30;
export const LOAN_BENCH = 0.25;
export const LOAN_FORM = -0.35;
export const RETIRE_AGE = 34;
export const LAST_AGE = 40;
/** Offers: clubs with Q within OVR − OFFER_BELOW..OVR + OFFER_ABOVE. */
export const OFFER_BELOW = 9;
/** Established players only move to top flights, even after clubs change divisions. */
export const TOP_FLIGHT_OVR = 78;
export const PROVEN_GAP = 5;
export const OFFER_ABOVE = 10;
/** Minimum age for overseas offers and usual OVR threshold outside scouting exceptions. */
export const ABROAD_AGE = 19;
export const ABROAD_OVR = 72;
/** Chance per season that South American clubs scout European players based elsewhere.
 * The usual eligibility and offer draws still apply. */
export const SOUTH_AMERICA_SCOUTING_CHANCE = 0.05;

/** European scouting of prospects and South American regulars. Log odds for
 * a 27-year-old 75 OVR regular in a top division of strength tier 1. */
export const EUROPE_SCOUTING = {
  base: -2, age: 0.2, maxAgeEffect: 1.4, rating: 0.32, tier: 1.1, division: 0.55,
  form: 3.2, pastForm: 1.2, sampleApps: 20, worldClass: 85,
} as const;

/** Events: the chance of one at a decision (not the first), and their numbers. */
export const EVENT_CHANCE = 0.35;
export const NUTRITION_GOOD = 0.6;
export const NUTRITION_UP = 4;
export const NUTRITION_DOWN = -2;
export const DEVELOPMENT_PLANS = {
  nutrition: { chance: NUTRITION_GOOD, gain: NUTRITION_UP, setback: NUTRITION_DOWN },
  trainer: { chance: 0.85, gain: 6, setback: -2 },
} as const;
export const POSITION_MINUTES = 1.2;
export const POSITION_TRAINING = 0.5;
/** Mentor a prospect: the club × e^MENTOR_CLUB, the player's minutes × MENTOR_MINUTES, for the next block. */
export const MENTOR_CLUB = 0.04;
export const MENTOR_MINUTES = 0.85;
export const MENTOR_AFFINITY = 3;
/** Play through the pain: a lasting PAIN_COST at PAIN_RISK; resting halves the next season's minutes. */
export const PAIN_RISK = 0.3;
export const PAIN_COST = -2;
export const REST_MINUTES = 0.5;
export const REST_UP = 1;
/** Captain's armband (from CAPTAIN_AGE, starters only): the club × e^CAPTAIN_CLUB, minutes at least STARTER, while captain and above the squad minimum. */
export const CAPTAIN_AGE = 27;
export const CAPTAIN_CLUB = 0.03;

/** The positions, and each one's profile. */
export const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LM", "RM", "LW", "RW", "ST"] as const;
export type Position = (typeof POSITIONS)[number];
/** A nearby role for one club season. Keep goalkeepers in goal. */
export const NEW_ROLE: Partial<Record<Position, Position>> = {
  CB: "CDM", LB: "LM", RB: "RM", CDM: "CB", CM: "CAM", CAM: "CM",
  LM: "LB", RM: "RB", LW: "ST", RW: "ST", ST: "CAM",
};
export const FEET = ["right", "left"] as const;
export type Foot = (typeof FEET)[number];
/** Where each position stands on the set-up's pitch map (left and top, % of the pitch, attacking upwards). */
export const PITCH: Readonly<Record<Position, readonly [number, number]>> = {
  ST: [50, 11],
  LW: [17, 19],
  RW: [83, 19],
  CAM: [50, 31],
  LM: [15, 45],
  CM: [50, 50],
  RM: [85, 45],
  CDM: [50, 64],
  LB: [16, 75],
  CB: [50, 78],
  RB: [84, 75],
  GK: [50, 92],
};
export type Profile = "GK" | "CB" | "FB" | "CDM" | "CM" | "CAM" | "W" | "ST";
export const PROFILE: Readonly<Record<Position, Profile>> = {
  GK: "GK",
  CB: "CB",
  LB: "FB",
  RB: "FB",
  CDM: "CDM",
  CM: "CM",
  CAM: "CAM",
  LM: "W",
  RM: "W",
  LW: "W",
  RW: "W",
  ST: "ST",
};
/** By profile: share of his club's goals and assists for a starter, the peak's shift in years, clean sheets counted. */
export const PROFILES: Readonly<Record<Profile, { goals: number; assists: number; peakShift: number; cleanSheets: boolean }>> = {
  GK: { goals: 0, assists: 0, peakShift: 3, cleanSheets: true },
  CB: { goals: 0.035, assists: 0.02, peakShift: 1, cleanSheets: true },
  FB: { goals: 0.025, assists: 0.08, peakShift: 0, cleanSheets: true },
  CDM: { goals: 0.03, assists: 0.05, peakShift: 1, cleanSheets: false },
  CM: { goals: 0.06, assists: 0.1, peakShift: 0, cleanSheets: false },
  CAM: { goals: 0.11, assists: 0.15, peakShift: 0, cleanSheets: false },
  W: { goals: 0.13, assists: 0.15, peakShift: -1, cleanSheets: false },
  ST: { goals: 0.24, assists: 0.12, peakShift: -1, cleanSheets: false },
};

/** Central onset of natural decline. A fast start never brings this forward. */
export const DECLINE_AGE: Record<Profile, number> = {
  W: 29, ST: 30, FB: 30, CAM: 30, CM: 31, CDM: 31, CB: 32, GK: 34,
};
