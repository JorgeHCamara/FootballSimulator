import assert from "node:assert/strict";
import { test } from "node:test";
import { CUPS } from "../config/cups.ts";
import { LEAGUES } from "../config/leagues.ts";
import { competitionIds } from "../data/registry/competitions.ts";
import all from "../data/registry/clubs.json" with { type: "json" };
import states from "../data/registry/2027.json" with { type: "json" };
import memberships from "../data/registry/2026.json" with { type: "json" };
import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { buildCareerData, careerDataVersion } from "./career/buildData.ts";
import { parseCareerData } from "./career/data.ts";
import { initialRosters } from "./career/divisions.ts";
import { newCareer } from "./career/game.ts";
import { reconcile } from "./career/storage.ts";
import { clubById, clubIdsForSeason, competitionsForClub, footballDataTeams, registeredTeams, registryId } from "./clubRegistry.ts";
import { clubIdMapper } from "./providerIds.ts";

test("all competitions, clubs and season memberships have stable numeric keys", () => {
  const ids = [...LEAGUES, ...CUPS].map(c => competitionIds[c.code]);
  assert.equal(ids.length, 54);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(all.map(c => c.id)).size, all.length);
  assert.deepEqual([...memberships, ...states].map(m => m.competitionId).sort(), ids.sort());
  for (const c of all) {
    assert.ok(Number.isSafeInteger(c.id) && c.id > 0 && c.name && c.shortName && c.tla);
  }
  for (const id of ids) {
    const clubs = clubIdsForSeason(id, states.some(s => s.competitionId === id) ? 2027 : 2026);
    assert.ok(clubs.length > 0);
    assert.equal(new Set(clubs).size, clubs.length);
    for (const cid of clubs) assert.ok(clubById(cid));
  }
  const domestic = LEAGUES.filter(l => !l.continental).flatMap(l => clubIdsForSeason(competitionIds[l.code], 2026));
  assert.equal(new Set(domestic).size, 702);
  assert.ok(competitionsForClub(359, 2026).includes(competitionIds.PL));
  assert.ok(competitionsForClub(359, 2026).includes(competitionIds.FAC));
  assert.deepEqual(competitionsForClub(359, 2025), []);
  for (const id of domestic) {
    const club = clubById(id)!;
    assert.ok(club.stadium && club.capacity && club.founded, club.name);
  }
  assert.deepEqual(clubById(132)?.colors, { primary: "#DC052D", secondary: "#FFFFFF", tertiary: "#0066B2" });
  assert.deepEqual(clubById(7635)?.colors, { primary: "#D71920", secondary: "#101010", tertiary: "#FFD700" });
  assert.equal(clubById(364)?.colors?.tertiary, undefined);
});

test("club profiles have distinct main colors, a locality and valid venue facts", () => {
  for (const record of all) {
    const c = clubById(record.id)!;
    const label = `${c.id} ${c.name}`;
    assert.ok(c.city?.trim(), label);
    assert.ok(c.colors?.primary && c.colors.secondary, label);
    assert.notEqual(c.colors.primary, c.colors.secondary, label);
    for (const color of Object.values(c.colors)) assert.match(color, /^#[0-9A-F]{6}$/, label);
    if (c.founded !== undefined) {
      assert.ok(Number.isInteger(c.founded) && c.founded >= 1800 && c.founded <= new Date().getFullYear(), label);
    }
    if (c.stadium !== undefined) assert.ok(c.stadium.trim(), label);
    if (c.capacity !== undefined) {
      assert.ok(c.stadium && Number.isSafeInteger(c.capacity) && c.capacity > 0, label);
    }
  }
});

test("resolve legacy numbers in their own competition and preserve My World links", () => {
  assert.equal(clubById(registryId("GSL", 20043))?.name, "Volos NFC");
  assert.equal(clubById(registryId("BSC", 20043))?.name, "Maranhão");
  assert.equal(WORLD_CLUBS.BRA?.[20043]?.[0], "Maranhão");
  assert.equal(WORLD_CLUBS.BRA?.[20024]?.[0], "Guarani");
  assert.equal(clubById(registryId("UEL", 20024))?.name, "Ararat-Armenia");
  assert.ok(clubIdsForSeason(competitionIds.CDB, 2026).includes(registryId("BSC", 20043)));
});

test("provider changes and new entrants leave fixtures and unrecognized teams intact", () => {
  const resolve = clubIdMapper({ 999999: 359 });
  const guest = { id: resolve(999998), name: "Guest", shortName: "Guest", tla: "GST" };
  const teams = registeredTeams("FAC", [{ ...guest, id: resolve(999999) }, guest]);
  assert.deepEqual(teams.map(t => [t.id, t.name]), [[359, "Arsenal"], [999998, "Guest"]]);
  assert.deepEqual(footballDataTeams("PL", 2026, [{ ...guest, id: 359 }]), [{ ...guest, id: 359 }]);
});

test("the pre-registry Career save resumes without resetting divisions or a pending decision", () => {
  const body = buildCareerData();
  const data = parseCareerData(body, careerDataVersion(body));
  const old = newCareer(data, { name: "Test", number: 9, foot: "right", country: "Brazil", position: "ST", seed: 7, speed: "intense" });
  old.data = "aaf30de0cd";
  assert.deepEqual(reconcile(data, structuredClone(old)), { ...old, data: data.version });
  old.data = "1e1ea45fee";
  const teams = initialRosters(data, old);
  teams.BSC = teams.BSC!.filter(id => id !== 9303);
  [teams.BSA![0], teams.BSB![0]] = [teams.BSB![0]!, teams.BSA![0]!];
  old.rosters = teams;
  const resumed = reconcile(data, JSON.parse(JSON.stringify(old)));
  assert.deepEqual(resumed.rosters, { ...teams, BSC: [...teams.BSC, 9303] });
  assert.deepEqual(resumed.decision, old.decision);
  assert.deepEqual(resumed.blocks, old.blocks);
  assert.equal(resumed.data, data.version);
  assert.equal(data.club.get(20043)?.league, "GSL");
  assert.equal(data.club.get(9303)?.league, "BSC");
});
