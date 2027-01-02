import { ABROAD_OVR, CAPTAIN_AGE, MENTOR_AFFINITY, ROTATION, STARTER, START_AGE } from "./constants.ts";
import type { CareerData } from "./data.ts";
import { squadLevel } from "./divisions.ts";
import { clamp, hashSeed, minutesShare, seasonForm } from "./engine.ts";
import type { CareerState, Option, SeasonRecord } from "./game.ts";
import { rivalry } from "./rivalries.ts";

type FanStatus = "villain" | "unpopular" | "neutral" | "appreciated" | "favourite" | "icon" | "legend";
type Departure = "transfer" | "sale" | "release";

/** Only store choices that cannot be recovered from a season's stats. */
export interface LoyaltyChoice {
  departure?: Departure;
  renewed?: boolean;
  stayedDown?: boolean;
  declinedClub?: number;
}

interface Relationship {
  club: number;
  q: number;
  affinity: number;
  peakStatus: FanStatus;
  status: FanStatus;
  seasons: number;
  permanent: number;
  apps: number;
  honours: number;
  promotions: number;
  standout: number;
  captained: boolean;
  lastAge: number;
  departure?: Departure;
  stayedDown: boolean;
  crossed: boolean;
}

type Story = "home" | "return" | "rival" | "loyal" | "stayed" | "bounce" | "pressure" | "form" | "cold";
interface FanSeason {
  status: FanStatus;
  milestone?: FanStatus;
  story?: Story;
  other?: number;
  apps: number;
  seasons: number;
}

const levels: FanStatus[] = ["villain", "unpopular", "neutral", "appreciated", "favourite", "icon", "legend"];
function standing(r: Relationship): FanStatus {
  const a = r.affinity;
  if (a <= -70) return "villain";
  if (a <= -30) return "unpopular";
  // A major club expects silverware. Taking a small club through the
  // divisions or a decade of outstanding service can be just as memorable.
  const elite = r.q >= 80;
  const legacy = elite ? r.honours >= 3 && r.standout >= 2
    : r.promotions >= 2 || r.honours > 0 || (r.seasons >= 10 && r.standout >= 4);
  if (a >= 85 && r.permanent >= (elite ? 8 : 6) && r.apps >= (elite ? 220 : 150) && legacy) return "legend";
  if (a >= 65 && r.seasons >= 4 && r.apps >= 90) return "icon";
  if (a >= 45 && r.apps >= 35) return "favourite";
  return a >= 20 ? "appreciated" : "neutral";
}

function seasonCredit(s: SeasonRecord, q: number, form: number, r: Relationship) {
  const regular = s.minutes >= ROTATION && s.apps >= 10;
  const great = regular && form >= 0.35;
  const cups = (s.cups ?? []).filter(c => c.winner === s.club && c.apps > 0);
  const honours = (regular && s.title ? 1 : 0) + cups.length;
  const captain = s.captain && !r.captained;
  r.captained ||= s.captain;
  r.honours += honours;
  if (great) r.standout++;
  if (regular && s.promoted) r.promotions++;
  const performance = great ? 6 : regular && form > 0.05 ? 3 : regular && form < -0.35 ? -7 : 0;
  const silverware = (regular && s.title ? 10 : 0) + cups.reduce((n, c) =>
    n + (c.name === "Champions League" || c.name === "Libertadores" ? 15 : 6), 0);
  const expectations = clamp(1 + (74 - q) / 36, 0.65, 1.5);
  const achievement = Math.min(18, Math.round((silverware + (regular && s.promoted ? 8 : 0)) * expectations));
  const loyalty = (s.loyalty?.renewed ? 5 : 0) + (s.loyalty?.declinedClub ? 8 : 0) + (s.loyalty?.stayedDown ? 12 : 0);
  const service = regular ? (s.minutes >= STARTER ? 5 : 3) : s.apps >= 5 ? 1 : 0;
  // A treble and a renewal cannot produce a legend overnight.
  const mentoring = s.mentored ? MENTOR_AFFINITY : 0;
  const gain = Math.min(28, service + performance + achievement + Math.min(loyalty, 12) + (captain ? 5 : 0) + mentoring);
  return gain > 0 && r.affinity >= 65 ? Math.round(gain * 0.7) : gain;
}

/** Estimate the supporter reaction to a permanent move.
 * Permanent ownership survives loans. Never assume an old exit was voluntary. */
function rivalCost(r: Relationship, to: number, age: number, owner?: number, exit?: Departure) {
  // Both moves must be known before blaming a former player for an indirect switch.
  const departure = r.club === owner ? exit : exit === "transfer" ? r.departure : undefined;
  const level = rivalry(r.club, to);
  if (!level || !departure || !r.permanent || r.crossed) return 0;
  const gap = Math.max(0, age - r.lastAge - 1);
  const scale = { local: 1, historic: 0.8, sporting: 0.4 }[level];
  const choice = departure === "transfer" ? 1 : departure === "sale" ? 0.1 : 0.05;
  const attachment = Math.min(1, r.apps / 40);
  const shock = 30 + Math.max(0, r.affinity) * 1.4 + (r.captained ? 14 : 0);
  return Math.round(shock * scale * attachment * choice * Math.pow(0.6, gap));
}

function newRelationship(club: number, q: number): Relationship {
  return { club, q, affinity: 0, peakStatus: "neutral", status: "neutral", seasons: 0, permanent: 0,
    apps: 0, honours: 0, promotions: 0, standout: 0, captained: false, lastAge: 0, stayedDown: false, crossed: false };
}

/** Replay at most 25 seasons. Old saves gain a history without rewriting
 * completed blocks. Each archive shows the relationship at that time. */
export function clubLegacy(state: CareerState) {
  const clubs = new Map<number, Relationship>();
  const years = new Map<number, FanSeason>();
  const distinctions = new Set<"oneClub" | "homecoming" | "loyal" | "legend" | "captain" | "enemy" | "journeyman">();
  const captains = new Map<number, number>();
  let owner: Relationship | undefined;
  let first: number | undefined;
  let previous: SeasonRecord | undefined;
  for (const block of state.blocks) for (const s of block.seasons) {
    first ??= s.club;
    const r = clubs.get(s.club) ?? newRelationship(s.club, block.q);
    const before = r.status;
    const news: FanSeason = { status: before, apps: r.apps + s.apps, seasons: r.seasons + 1 };
    if (!s.loan && owner?.club !== s.club) {
      if (owner) {
        owner.departure = s.loyalty?.departure;
        owner.stayedDown = false;
      }
      let strongest = 0;
      for (const former of clubs.values()) {
        const cost = rivalCost(former, s.club, s.age, owner?.club, s.loyalty?.departure);
        if (!cost) continue;
        former.crossed = true;
        former.affinity = Math.max(-100, former.affinity - cost);
        former.status = standing(former);
        if (cost >= 10 && cost > strongest && former.departure === "transfer") {
          news.story = "rival";
          news.other = former.club;
          strongest = cost;
        }
      }
      if (r.permanent && r.lastAge < s.age - 1 && r.affinity >= 20) {
        news.story ??= s.club === first ? "home" : "return";
        if (s.club === first) distinctions.add("homecoming");
      }
      r.crossed = false;
      delete r.departure;
      owner = r;
    }
    if (s.loyalty?.stayedDown) {
      r.stayedDown = true;
      news.story = "stayed";
    } else if (s.loyalty?.declinedClub) {
      news.story = "loyal";
      news.other = s.loyalty.declinedClub;
    }
    if (r.stayedDown && s.promoted && !s.loan && s.apps >= 10) {
      distinctions.add("loyal");
      news.story = "bounce";
      r.stayedDown = false;
    }
    const form = s.table.length ? seasonForm(state.setup.position, s.minutes, s) : 0;
    const honours = r.honours;
    const gain = seasonCredit(s, block.q, form, r);
    r.affinity = clamp(r.affinity + gain, -100, 100);
    r.seasons++;
    if (!s.loan) r.permanent++;
    r.apps += s.apps;
    r.lastAge = s.age;
    r.status = standing(r);
    if (levels.indexOf(r.status) > levels.indexOf(r.peakStatus)) {
      r.peakStatus = r.status;
      news.milestone = r.status;
    }
    if (s.captain) {
      const n = (captains.get(s.club) ?? 0) + r.honours - honours;
      captains.set(s.club, n);
      if (n >= 2) distinctions.add("captain");
    }
    if (!news.milestone && !news.story && s.apps >= 12) {
      if (form < -0.35 && r.seasons === 1 && previous && !s.loan && block.q >= 75) news.story = "pressure";
      else if (form < -0.35 && before !== r.status && r.affinity < 20) news.story = "cold";
      else if (form >= 0.6 && r.affinity < 45 && r.standout === 1) news.story = "form";
    }
    news.status = r.status;
    clubs.set(s.club, r);
    years.set(s.age, news);
    previous = s;
  }
  for (const r of clubs.values()) {
    if (r.status === "legend") distinctions.add("legend");
    if (r.status === "villain") distinctions.add("enemy");
  }
  if (clubs.size === 1 && (owner?.seasons ?? 0) >= 5) distinctions.add("oneClub");
  if (clubs.size >= 7) distinctions.add("journeyman");
  return { clubs, years, distinctions: [...distinctions], first, owner: owner?.club };
}

/** Only report a reception for a real away fixture. The simulation has
 * season totals, so never claim the player scored or appeared in that match. */
export function reception(state: CareerState, year: SeasonRecord) {
  if (!year.fixtures || year.age <= START_AGE) return;
  const prior = { ...state, blocks: state.blocks.map(b => ({ ...b, seasons: b.seasons.filter(s => s.age < year.age) })) };
  const history = clubLegacy(prior);
  let match = 0;
  for (const [, home, away] of year.fixtures) {
    if (home === year.club || away === year.club) match++;
    if (away !== year.club) continue;
    const former = history.clubs.get(home);
    if (!former || year.age - former.lastAge > 3) continue;
    const visited = prior.blocks.some(b => b.seasons.some(s => s.age > former.lastAge &&
      s.fixtures?.some(([, h, a]) => h === home && a === s.club)));
    if (visited) continue;
    const loss = year.loan ? 0 : rivalCost(former, year.club, year.age, history.owner, year.loyalty?.departure);
    if (former.affinity - loss <= -30 || (former.affinity - loss >= 45 && former.apps >= 35)) {
      return { club: home, match, hostile: former.affinity - loss < 0 };
    }
  }
}

function departureReason(state: CareerState): Departure {
  const kind = state.decision?.kind;
  return kind === "free" ? "release" : kind === "sale" ? "sale" : "transfer";
}

export function moveContext(state: CareerState, to: number) {
  if (state.decision?.kind === "loan" || state.decision?.kind === "academy") return {};
  const { clubs, first, owner } = clubLegacy(state);
  const departure = departureReason(state);
  const past = clubs.get(to);
  const back = past?.permanent && past.affinity >= 20 && to !== owner && past.lastAge < state.age - 1
    ? to === first ? "home" : "return" : undefined;
  if (departure !== "transfer" || to === owner) return { back };
  let warning: number | undefined;
  let worst = 9;
  let former: Relationship | undefined;
  for (const r of clubs.values()) {
    if (!r.permanent || !rivalry(r.club, to)) continue;
    if (r.club !== owner && levels.indexOf(r.status) < levels.indexOf("favourite")) continue;
    const cost = rivalCost(r, to, state.age, owner, departure);
    if (r.club === owner && cost >= 10) return { warning: owner, back };
    if (r.departure === "transfer" && cost > worst) {
      worst = cost;
      warning = r.club;
    }
    // Keep the strongest qualifying connection after the reaction fades.
    if (r.club !== owner && (!former || r.affinity > former.affinity ||
        (r.affinity === former.affinity && r.lastAge > former.lastAge))) former = r;
  }
  return { warning: warning ?? former?.club, back };
}

/** Count offers only during uninterrupted permanent service. Returned
 * players must complete two fresh seasons before either offer can recur. */
export function canOfferCaptaincy(state: CareerState, club: number) {
  if (state.club !== club || state.parent !== null || state.effects.captain ||
      state.lastEvent?.kind === "captain" || state.captainOffers?.includes(club)) return false;
  const history = state.blocks.flatMap(b => b.seasons);
  let breakAt = history.length - 1;
  while (breakAt >= 0 && history[breakAt]!.club === club && !history[breakAt]!.loan) breakAt--;
  const spell = history.slice(breakAt + 1);
  if (spell.some(s => s.captain)) return false;
  return spell.length >= 2 || !history.slice(0, breakAt + 1).some(s => s.club === club);
}

/** Use the existing stay/renew button. A promised armband is only offered
 * to an established starter who can still start next year. */
export function loyaltyOffer(data: CareerData, state: CareerState) {
  const d = state.decision;
  const last = state.blocks.at(-1)?.seasons.at(-1);
  if (!d || !last || last.loan || last.club !== state.club || !d.options.some(o => o.kind === "stay")) return;
  if (last.relegated && (d.kind === "relegation" || d.kind === "renew")) return { kind: "stayed" } as const;
  if ((d.kind !== "transfer" && d.kind !== "renew") || last.loyalty?.declinedClub) return;
  const q = data.club.get(last.club)?.q;
  if (!q) return;
  const bid = d.options.find(o => o.kind === "club" && !o.loan &&
    (data.club.get(o.club)?.q ?? 0) >= Math.max(q + 5, 74));
  if (bid?.kind !== "club") return;
  const r = clubLegacy(state).clubs.get(last.club)!;
  if (r.permanent < 2 || r.affinity < 20) return;
  const level = squadLevel(data, state, last.club);
  const captain = last.ovr >= level.minimum && state.age >= CAPTAIN_AGE && r.affinity >= 45 && last.minutes >= STARTER &&
    minutesShare(last.ovr, level.q, state.age) >= STARTER && canOfferCaptaincy(state, last.club);
  return { kind: captain ? "armband" : "loyal", other: bid.club } as const;
}

export function loyaltyChoice(state: CareerState, option: Option, offer: ReturnType<typeof loyaltyOffer>): LoyaltyChoice | undefined {
  const d = state.decision!;
  if (option.kind === "club" && !option.loan && d.kind !== "academy") {
    return { departure: departureReason(state) };
  }
  if (option.kind !== "stay") return;
  if (d.kind !== "renew" && !offer) return;
  return {
    ...(d.kind === "renew" && { renewed: true }),
    ...(offer?.kind === "stayed" && { stayedDown: true }),
    ...(offer?.other && { declinedClub: offer.other }),
  };
}

/** Prefer a plausible reunion without weakening restrictions on upward moves.
 * An older player can take a step down for a homecoming, even to a club that
 * has changed divisions. Use a separate draw so unrelated offers stay stable. */
export function relationshipBids(data: CareerData, state: CareerState, pool: number[], ovr: number) {
  if (state.age < 20 || state.parent !== null) return [];
  const { clubs, first } = clubLegacy(state);
  const last = state.blocks.at(-1)?.seasons.at(-1);
  if (!last) return [];
  const veteran = state.age >= 32;
  const matches: number[] = [];
  for (const r of clubs.values()) {
    const c = data.club.get(r.club);
    if (!c || !r.permanent || r.club === last.club || r.affinity < 20 || r.lastAge >= state.age - 1) continue;
    const home = r.club === first;
    const chance = (veteran ? 45 : 10) + (home ? 15 : 0) + (r.affinity >= 45 ? 15 : 0) +
      (last.minutes < ROTATION ? 10 : 0);
    if (hashSeed(state.setup.seed, "reunion", state.age, r.club) % 100 >= chance) continue;
    if (!pool.includes(r.club)) {
      const domestic = data.league.get(c.league)?.country === state.setup.country;
      const affordable = ovr - c.q <= (home && state.age >= 35 ? 20 : 12);
      if (!veteran || ovr >= 80 || !affordable || c.q >= Math.min(ovr, 74) || (ovr < ABROAD_OVR && !domestic)) continue;
      const league = data.leagues.find(l => (state.rosters?.[l.code] ?? l.clubs).includes(r.club));
      const source = data.league.get(last.league);
      if (!league || !source || league.tier < source.tier || (!league.up && source.up)) continue;
      if (!league.up && league.country !== source.country && c.rank <= 4) continue;
      pool.push(r.club);
    }
    matches.push(r.club);
  }
  // Occasionally bring an already eligible derby offer to the front.
  // Keep both the quality limits and the other open-market slot intact.
  if (!matches.length && (clubs.get(last.club)?.apps ?? 0) >= 35 &&
      hashSeed(state.setup.seed, "derby", state.age, last.club) % 100 < 15) {
    return pool.filter(id => rivalry(last.club, id));
  }
  return matches;
}
