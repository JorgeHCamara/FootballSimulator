/*
 * FootSimu Career (issue #267): every tuning number of the game, in one place. Strength is the clubs' level c (see
 * data.ts: 0.5(ln attack − ln defence) on the Premier League's scale), mapped onto the players' 0-99 scale as Q.
 */

/** The data file's format (a save from another format starts over). */
export const CAREER_DATA_FORMAT = 1;
/** The save's version (localStorage). */
export const CAREER_SAVE_VERSION = 1;

/** One tier below the Premier League: × this on attack, ÷ on defence (src/lib/continental.ts's scale). */
export const TIER_FACTOR = 0.85;
/** Q = Q_MIN + Q_RANGE·(c − cmin)/(cmax − cmin): the weakest club 48, the strongest 88. */
export const Q_MIN = 48;
export const Q_RANGE = 40;
/** Club level bars (1-5): Q below each bound. */
export const STAR_BANDS = [55, 62, 69, 76] as const;

/** A career season's goals per game, home and away (the same in every league). */
export const AVG_HOME_GOALS = 1.5;
export const AVG_AWAY_GOALS = 1.2;
/** Each club's form for a season: attack and defence × e^N(0, this). */
export const SEASON_NOISE = 0.15;
/** The player's pull on his club: × e^(PULL·(OVR − Q)), at most PULL_MIN..PULL_MAX, in full for a starter. */
export const PULL = 0.012;
export const PULL_MIN = 0.94;
export const PULL_MAX = 1.12;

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
/** Appearances: (league games + CUP_GAMES) × minutes. */
export const CUP_GAMES = 8;
/** Goals: × min(GOALS_CAP, e^(GOALS_SKILL·(OVR − Q))); assists the same with ASSISTS_CAP. */
export const GOALS_SKILL = 0.025;
export const GOALS_CAP = 1.6;
export const ASSISTS_CAP = 1.5;
/** A title counts as the player's when his club won the league and he played at least this share. */
export const TITLE_MINUTES = 0.3;

/** Hidden potential: N(POTENTIAL_MEAN, POTENTIAL_SD), within POTENTIAL_MIN..POTENTIAL_MAX. */
export const POTENTIAL_MEAN = 74;
export const POTENTIAL_SD = 7;
export const POTENTIAL_MIN = 58;
export const POTENTIAL_MAX = 92;
/** The scouting note at 16: the potential's stars (1-5) from a noisy read, N(0, SCOUT_NOISE). */
export const SCOUT_NOISE = 4;
export const SCOUT_BANDS = [66, 71, 77, 83] as const;

/** Development D, each season while age ≤ DEV_AGE: += DEV_MINUTES·(m − DEV_PIVOT) + DEV_LEVEL·clamp((Q − 60)/30, −1, 1). */
export const DEV_AGE = 24;
export const DEV_MINUTES = 1.2;
export const DEV_PIVOT = 0.28;
export const DEV_LEVEL = 0.6;
export const DEV_MIN = -6;
export const DEV_MAX = 8;
/** Annual changes from the last published rating. A young regular can earn a breakout year. */
export const YOUTH_GAIN = 3;
export const BREAKOUT_GAIN = 4;
export const PRIME_GAIN = 2;
export const PEAK_AGE = 26;
export const VETERAN_AGE = 32;
export const MAX_DECLINE = 2;
/** Typical share of league games ending in a clean sheet. */
export const CLEAN_SHEET_RATE = 0.27;
/** The ageing curve: share of the potential by age (linear between). */
export const CURVE: readonly (readonly [number, number])[] = [
  [16, 0.64],
  [18, 0.75],
  [20, 0.84],
  [22, 0.92],
  [24, 0.975],
  [26, 1.0],
  [28, 0.99],
  [30, 0.96],
  [32, 0.91],
  [34, 0.85],
  [36, 0.78],
  [38, 0.72],
  [40, 0.66],
];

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

/** The game's ages: starts at 16, a loan from 18 (until LOAN_LAST), transfer windows from 20, retirement from 34, ends by 40. */
export const START_AGE = 16;
/** What the header shows before his first season: OVR 50, worth VALUE_BASE. */
export const START_OVR = 50;
export const LOAN_AGE = 18;
export const LOAN_LAST = 20;
export const TRANSFER_AGE = 20;
export const RETIRE_AGE = 34;
export const LAST_AGE = 40;
/** Offers: clubs with Q within OVR − OFFER_BELOW..OVR + OFFER_ABOVE. */
export const OFFER_BELOW = 9;
/** Established players only move to top flights, even after clubs change divisions. */
export const TOP_FLIGHT_OVR = 78;
export const PROVEN_GAP = 5;
export const OFFER_ABOVE = 10;
/** Offers come only from the player's country under this age or below this OVR. */
export const ABROAD_AGE = 19;
export const ABROAD_OVR = 72;

/** Seasons a decision plays, by speed. */
export const SPEEDS = { intense: 1, normal: 2, express: 4 } as const;
export type Speed = keyof typeof SPEEDS;

/** Events: the chance of one at a decision (not the first), and their numbers. */
export const EVENT_CHANCE = 0.35;
export const NUTRITION_GOOD = 0.6;
export const NUTRITION_UP = 3;
export const NUTRITION_DOWN = -2;
/** Mentor a prospect: the club × e^MENTOR_CLUB, the player's minutes × MENTOR_MINUTES, for the next block. */
export const MENTOR_CLUB = 0.04;
export const MENTOR_MINUTES = 0.85;
/** Play through the pain: a lasting PAIN_COST at PAIN_RISK; resting halves the next season's minutes. */
export const PAIN_RISK = 0.3;
export const PAIN_COST = -2;
export const REST_MINUTES = 0.5;
/** Captain's armband (from CAPTAIN_AGE, starters only): the club × e^CAPTAIN_CLUB, minutes at least STARTER, for the next block. */
export const CAPTAIN_AGE = 27;
export const CAPTAIN_CLUB = 0.03;

/** The positions, and each one's profile. */
export const POSITIONS = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LM", "RM", "LW", "RW", "ST"] as const;
export type Position = (typeof POSITIONS)[number];
export const FEET = ["right", "left"] as const;
export type Foot = (typeof FEET)[number];
/** Where each position stands on the set-up's pitch map (left and top, % of the pitch, attacking upwards). */
export const PITCH: Readonly<Record<Position, readonly [number, number]>> = {
  ST: [50, 11],
  LW: [17, 19],
  RW: [83, 19],
  CAM: [50, 31],
  LM: [15, 45],
  CM: [50, 48],
  RM: [85, 45],
  CDM: [50, 64],
  LB: [16, 75],
  CB: [50, 79],
  RB: [84, 75],
  GK: [50, 93],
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
