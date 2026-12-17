import assert from "node:assert/strict";
import { it } from "node:test";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { choose, newCareer, seasons, structuralDecision, type CareerState, type SeasonRecord } from "./game.ts";
import { rivalries, rivalry } from "./rivalries.ts";
import { reconcile } from "./storage.ts";
import { clubLegacy, loyaltyOffer, moveContext, reception } from "./supporters.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));
const santa = 20039, sport = 7635, benfica = 1929, sporting = 2250, madrid = 86;

function season(state: CareerState, club: number, overrides: Partial<SeasonRecord> = {}) {
  const { league, q } = data.club.get(club)!;
  const year: SeasonRecord = {
    age: state.age++, club, league, ovr: 80, minutes: 0.9, apps: 34, goals: 33, assists: 14,
    cleanSheets: 0, performance: 0.85, title: true, place: 1, promoted: false, relegated: false,
    loan: false, captain: false, value: 2500000, table: [[club, 34, 26, 5, 3, 89, 25]], ...overrides,
  };
  state.blocks.push({ club, league, q, loan: year.loan, seasons: [year] });
  state.club = club;
  state.league = league;
  return year;
}

function veteran(club: number, count = 8, captained = true) {
  const s = newCareer(data, { seed: 12, country: "Brazil", name: "Jorginho", number: 11,
    foot: "right", position: "ST", speed: "intense" });
  s.age = 29 - count;
  for (let i = 0; i < count; i++) season(s, club, { captain: captained && i >= count - 2 });
  s.until = 32;
  s.signed = 26;
  s.decision = { kind: "transfer", options: [{ kind: "club", club: sporting }, { kind: "stay" }] };
  return s;
}

it("uses known, distinct club IDs and symmetric rivalry levels", () => {
  for (const [level, pairs] of Object.entries(rivalries)) for (const [a, b] of pairs) {
    assert.ok(data.club.has(a) && data.club.has(b) && Number(a) !== b);
    assert.equal(rivalry(a, b), level);
    assert.equal(rivalry(b, a), level);
  }
  assert.equal(rivalry(santa, sport), "local");
  assert.equal(rivalry(madrid, 83), "historic");
  assert.equal(rivalry(124, 132), "sporting");
  assert.equal(rivalry(santa, madrid), undefined);
});

it("rewards regular service and promotions at Santa Cruz, with higher expectations at Madrid", () => {
  const s = veteran(santa, 0);
  for (let i = 0; i < 7; i++) season(s, santa, { title: false, promoted: i < 2, captain: i === 5 });
  const history = clubLegacy(s);
  assert.equal(history.clubs.get(santa)?.status, "legend");
  assert.ok(history.distinctions.includes("oneClub"));
  assert.notEqual(history.years.get(29)?.status, "legend");
  assert.equal(clubLegacy(veteran(madrid, 7)).clubs.get(madrid)?.status, "icon");
  assert.equal(clubLegacy(veteran(madrid)).clubs.get(madrid)?.status, "legend");
  assert.ok(clubLegacy(veteran(madrid)).distinctions.includes("captain"));
  const keeper = veteran(santa, 0);
  keeper.setup.position = "GK";
  for (let i = 0; i < 6; i++) season(keeper, santa, { cleanSheets: 22, goals: 0, assists: 0 });
  assert.equal(clubLegacy(keeper).clubs.get(santa)?.status, "legend");
  const sub = veteran(madrid, 0);
  for (let i = 0; i < 9; i++) season(sub, madrid, { apps: 3, minutes: 0.05 });
  assert.equal(clubLegacy(sub).clubs.get(madrid)?.status, "neutral");
});

it("warns before a voluntary derby move, preserves the past and reports only a real away reception", () => {
  const s = veteran(benfica);
  const before = JSON.stringify(s);
  assert.equal(moveContext(s, sporting).warning, benfica);
  const next = choose(data, s, 0);
  const year = seasons(next).at(-1)!;
  const history = clubLegacy(next);
  assert.equal(JSON.stringify(s), before);
  assert.equal(history.years.get(28)?.status, "legend");
  assert.equal(history.years.get(29)?.story, "rival");
  assert.equal(history.clubs.get(benfica)?.status, "villain");
  assert.ok(history.distinctions.includes("enemy"));
  assert.ok(!history.distinctions.includes("legend"));
  assert.equal(reception(next, { ...year, age: year.age + 1 }), undefined);
  assert.equal(reception(next, year)?.hostile, true);
  assert.equal(reception(next, { ...year, fixtures: [[1, sporting, benfica, 0, 0]] }), undefined);
  assert.equal(reception(next, { ...year, fixtures: undefined }), undefined);
  assert.deepEqual(clubLegacy(reconcile(data, JSON.parse(JSON.stringify(next)))), history);
});

it("distinguishes a loan, a forced exit, a delayed move and an unknown old transfer", () => {
  for (const kind of ["sale", "free", "loan"] as const) {
    const s = veteran(benfica);
    const club = kind === "loan" ? data.league.get("PPL")!.clubs.find(id => id !== benfica && !rivalry(benfica, id))! : sporting;
    s.decision = { kind, options: [{ kind: "club", club, loan: kind === "loan" }] };
    assert.equal(moveContext(s, club).warning, undefined);
    const next = choose(data, s, 0);
    const h = clubLegacy(next);
    assert.equal(h.owner, kind === "loan" ? benfica : sporting);
    assert.ok(h.clubs.get(benfica)!.affinity >= 80);
    assert.notEqual(h.years.get(29)?.story, "rival");
    assert.equal(reception(next, seasons(next).at(-1)!)?.hostile, false);
  }
  const s = veteran(benfica);
  season(s, madrid, { loyalty: { departure: "transfer" } });
  season(s, sporting, { loyalty: { departure: "transfer" } });
  assert.notEqual(clubLegacy(s).clubs.get(benfica)?.status, "villain");
  const old = veteran(benfica);
  season(old, sporting);
  assert.equal(clubLegacy(old).clubs.get(benfica)?.status, "legend");
});

it("offers an earned captaincy for staying, never for signing elsewhere", () => {
  const s = veteran(santa, 8, false);
  s.decision = { kind: "renew", options: [{ kind: "club", club: 819 }, { kind: "stay" }] };
  assert.deepEqual(loyaltyOffer(data, s), { kind: "armband", other: 819 });
  const year = seasons(choose(data, s, 1)).at(-1)!;
  assert.equal(year.captain, true);
  assert.deepEqual(year.loyalty, { renewed: true, declinedClub: 819 });
  assert.equal(seasons(choose(data, s, 0)).at(-1)!.captain, false);
  seasons(s).at(-1)!.minutes = 0.2;
  assert.equal(loyaltyOffer(data, s)?.kind, "loyal");
});

it("keeps captaincy tied to the offering club and the new division's starting standard", () => {
  const state = veteran(santa, 8, false);
  state.decision = { kind: "renew", options: [{ kind: "club", club: 819 }, { kind: "stay" }] };
  const last = seasons(state).at(-1)!;
  last.ovr = 68;
  assert.equal(loyaltyOffer(data, state)?.kind, "armband");
  state.league = "BSA";
  assert.equal(loyaltyOffer(data, state)?.kind, "loyal");
  state.effects.captain = true;
  const signing = seasons(choose(data, state, 0)).at(-1)!;
  assert.equal(signing.captain, false);
  assert.ok(signing.minutes < 0.7);
});

it("remembers staying through relegation until the player wins promotion", () => {
  const s = veteran(sport);
  seasons(s).at(-1)!.relegated = true;
  s.decision = { kind: "relegation", options: [{ kind: "stay" }] };
  const stayed = choose(data, s, 0);
  const year = seasons(stayed).at(-1)!;
  assert.equal(year.loyalty?.stayedDown, true);
  year.promoted = false;
  assert.equal(clubLegacy(stayed).years.get(year.age)?.story, "stayed");
  season(stayed, sport, { promoted: true });
  assert.equal(clubLegacy(stayed).years.get(year.age + 1)?.story, "bounce");
  assert.ok(clubLegacy(stayed).distinctions.includes("loyal"));
});

it("gives a 74 OVR veteran a realistic way back to Santa Cruz, without bypassing prime transfer limits", () => {
  const s = veteran(santa, 6);
  for (let i = 0; i < 6; i++) season(s, 364, { ovr: 74 });
  s.until = 35;
  const offered = () => structuralDecision(data, s).options.some(o => o.kind === "club" && o.club === santa);
  let found = false;
  for (let i = 1; i <= 20; i++) {
    s.setup.seed = i;
    if (offered()) { found = true; break; }
  }
  assert.ok(found);
  assert.equal(moveContext(s, santa).back, "home");
  s.decision = structuralDecision(data, s);
  const back = choose(data, s, s.decision.options.findIndex(o => o.kind === "club" && o.club === santa));
  assert.ok(clubLegacy(back).distinctions.includes("homecoming"));
  assert.equal(clubLegacy(back).years.get(35)?.story, "home");
  assert.equal(clubLegacy(back).clubs.get(santa)?.seasons, 7);
  for (const year of seasons(s)) year.age -= 10;
  s.age = s.until = 25;
  seasons(s).at(-1)!.ovr = 92;
  for (let i = 1; i <= 20; i++) {
    s.setup.seed = i;
    assert.equal(offered(), false);
  }
});

it("gives an established favourite more time to recover without guaranteeing renewal", () => {
  const s = veteran(benfica);
  const poor = { goals: 0, assists: 0, title: false, performance: -1 };
  season(s, benfica, poor);
  season(s, benfica, poor);
  s.until = s.age;
  const newcomer = { ...s, blocks: s.blocks.slice(-2) };
  let reprieve = false;
  for (let i = 0; i < 30; i++) {
    s.setup.seed = i;
    if (structuralDecision(data, newcomer).kind === "free" && structuralDecision(data, s).kind === "renew") {
      reprieve = true;
      break;
    }
  }
  assert.ok(reprieve);
  season(s, benfica, poor);
  assert.equal(structuralDecision(data, s).kind, "free");
});

it("recognises a return to a former club without mistaking a loan recall for a homecoming", () => {
  const s = veteran(benfica);
  season(s, madrid, { loan: true });
  season(s, benfica);
  assert.ok(!clubLegacy(s).distinctions.includes("homecoming"));
  season(s, madrid, { loyalty: { departure: "transfer" } });
  season(s, sporting, { loyalty: { departure: "sale" } });
  assert.equal(clubLegacy(s).clubs.get(benfica)?.status, "legend");
  assert.equal(moveContext(s, madrid).back, "return");
});

it("names Dortmund on a Bayern return offer seven seasons later at Real Madrid", () => {
  const bayern = 132, dortmund = 124, arsenal = 359, atletico = 1068;
  const s = veteran(bayern, 0);
  s.setup.position = "LW";
  s.age = 24;
  season(s, bayern, { apps: 26, goals: 7, assists: 2 });
  season(s, bayern, { apps: 35, goals: 11, assists: 8 });
  for (const [apps, goals, assists] of [[35, 7, 10], [36, 12, 15], [38, 11, 12], [40, 10, 13], [34, 9, 9]] as const) {
    season(s, dortmund, { apps, goals, assists, title: s.age === 27 || s.age === 28,
      loyalty: s.age === 26 ? { departure: "transfer" } : undefined });
  }
  for (const club of [arsenal, madrid]) {
    season(s, club, { loyalty: { departure: "transfer" } });
    while (s.age < (club === arsenal ? 33 : 38)) season(s, club);
  }
  s.decision = { kind: "renew", options: [{ kind: "club", club: bayern }, { kind: "club", club: atletico }, { kind: "stay" }] };
  assert.equal(moveContext(s, bayern).warning, dortmund);
  assert.equal(moveContext(s, atletico).warning, madrid);
  assert.equal(moveContext(s, santa).warning, undefined);
  const before = clubLegacy(s).clubs.get(dortmund)!.affinity;
  season(s, bayern, { loyalty: { departure: "transfer" } });
  assert.ok(before - clubLegacy(s).clubs.get(dortmund)!.affinity < 10);
});

it("does not revive rival badges for brief neutral spells or loan clubs", () => {
  for (const loan of [false, true]) {
    const s = veteran(madrid, 1);
    season(s, benfica, loan ? { loan } : { apps: 2, minutes: 0.03, title: false });
    season(s, madrid, { loyalty: { departure: "transfer" } });
    for (let i = 0; i < 6; i++) season(s, madrid);
    assert.equal(moveContext(s, sporting).warning, undefined);
  }
});

it("requires Fan favourite for both recent and distant former-club badges only", () => {
  for (const [count, status] of [[1, "appreciated"], [2, "favourite"], [4, "icon"], [8, "legend"]] as const) {
    const s = veteran(santa, count);
    assert.equal(clubLegacy(s).clubs.get(santa)?.status, status);
    assert.equal(moveContext(s, sport).warning, santa);
    season(s, madrid, { loyalty: { departure: "transfer" } });
    const expected = status === "appreciated" ? undefined : santa;
    assert.equal(moveContext(s, sport).warning, expected);
    for (let i = 0; i < 7; i++) season(s, madrid);
    assert.equal(moveContext(s, sport).warning, expected);
  }
});

it("remembers captaincy offers across events, renewals, transfers and saved careers", () => {
  const renewal = { kind: "renew", options: [{ kind: "club", club: 819 }, { kind: "stay" }] } as const;
  // Seed 12 draws the armband on both steps 30 and 32 if eligible.
  const start = veteran(santa, 8, false);
  start.step = 29;
  start.until = 34;
  start.decision = { kind: "continue", options: [{ kind: "stay" }] };
  const fresh = choose(data, start, 0);
  assert.equal(fresh.decision?.event, "captain");
  for (const answer of [0, 1]) {
    const answered = choose(data, fresh, answer);
    answered.decision = { kind: "continue", options: [{ kind: "stay" }] };
    const later = choose(data, answered, 0);
    assert.equal(seasons(later).at(-1)!.captain, answer === 0);
    assert.notEqual(later.decision?.event, "captain");
    season(later, santa);
    later.decision = { ...renewal, options: [...renewal.options] };
    assert.equal(loyaltyOffer(data, later)?.kind, "loyal");
    later.decision = fresh.decision;
    assert.notEqual(reconcile(data, JSON.parse(JSON.stringify(later))).decision?.event, "captain");
  }
  fresh.decision = { ...renewal, options: [...renewal.options] };
  assert.equal(loyaltyOffer(data, fresh)?.kind, "armband");
  const moved = choose(data, fresh, 0);
  season(moved, santa);
  moved.decision = fresh.decision;
  assert.equal(loyaltyOffer(data, moved)?.kind, "loyal");
  season(moved, santa);
  assert.equal(loyaltyOffer(data, moved)?.kind, "armband");
  assert.equal(seasons(choose(data, moved, 1)).at(-1)!.captain, true);
  const old = veteran(santa);
  old.decision = fresh.decision;
  assert.equal(loyaltyOffer(data, old)?.kind, "loyal");
  for (let i = 0; i < 5; i++) season(old, sport);
  assert.equal(loyaltyOffer(data, old)?.kind, "armband");
});

it("retains an accepted armband across renewal, relegation and reload but clears it on departure", () => {
  const state = veteran(santa, 8, false);
  state.decision = { kind: "event", event: "captain", options: [{ kind: "accept" }] };
  const accepted = choose(data, state, 0);
  accepted.decision = { kind: "continue", options: [{ kind: "stay" }] };
  const first = choose(data, accepted, 0);
  const saved = reconcile(data, JSON.parse(JSON.stringify(first)));
  seasons(saved).at(-1)!.relegated = true;
  saved.decision = { kind: "renew", options: [{ kind: "stay" }, { kind: "club", club: sport }] };
  const renewed = choose(data, saved, 0);
  assert.deepEqual(seasons(renewed).slice(-2).map(s => s.captain), [true, true]);
  assert.equal(renewed.effects.boost, 0);
  for (const loan of [true, false]) {
    saved.decision = { kind: loan ? "loan" : "transfer", options: [{ kind: "club", club: benfica, loan }] };
    const moved = choose(data, saved, 0);
    assert.equal(seasons(moved).at(-1)!.captain, false);
    moved.decision = loan ? { kind: "return", options: [{ kind: "stay" }] }
      : { kind: "transfer", options: [{ kind: "club", club: santa }] };
    const returned = choose(data, moved, 0);
    assert.equal(seasons(returned).at(-1)!.captain, false);
    returned.decision = { kind: "continue", options: [{ kind: "stay" }] };
    assert.equal(seasons(choose(data, returned, 0)).at(-1)!.captain, false);
  }
});

it("keeps the armband through one difficult year but loses it after two consecutive struggles", () => {
  for (const struggle of [{ minutes: 0.35 }, { goals: 0, assists: 0, performance: -1 }]) {
    const state = veteran(santa);
    state.decision = { kind: "continue", options: [{ kind: "stay" }] };
    Object.assign(seasons(state).at(-1)!, struggle);
    assert.equal(seasons(choose(data, state, 0)).at(-1)!.captain, true);
    Object.assign(seasons(state).at(-2)!, struggle);
    assert.equal(seasons(choose(data, state, 0)).at(-1)!.captain, false);
  }
});
