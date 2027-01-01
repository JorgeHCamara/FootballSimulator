import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { isIP, SocketAddress } from "node:net";
import { applyFoundingMoves, FAN_LEAGUES, INITIAL_SEASON, reserveCountries } from "../config/fanLeagues.ts";
import { advance, COUNTRIES, roundDays, SEASON_DAYS, type Country, type Season } from "./fanLeagues.ts";
import { DAILY_NETWORK_LIMIT, DAY, type FanState } from "./fanLeagueState.ts";
import { monday, TARGET_WEEKS, withWeeklyBonuses } from "./fanWeeks.ts";

export type Claim = { clubId: number; season: number; day: number };
/** Raw tie-break times before an accepted point. Zero means the first point.
 * Only a weekly credit has a weeklyPrevious, scoped to this season's part of that week. */
export type FanPoint = { id: number; at: number; previous: number; weeklyPrevious?: number };
type Profile = { day: number; club: number; streak: number; total: number; weeklyCounted?: boolean };
type Fan = { lastCountry: Country; byCountry: Partial<Record<Country, Profile>> };
type Network = { key: string; supporter: string };
type Snapshot = { season: Season; history: Season[]; recent?: FanPoint[]; fan?: Fan; networkFull: boolean; error?: FanState["error"] };

const limit = 30;
const HOUR = DAY / 24;
const legacySlots = 64; // Read only during migration from the old rotating fields.
const countries = new Map(FAN_LEAGUES.flatMap(({ country, clubs }) => clubs.map(({ id }) => [id, country] as const)));
const storedCountries = new Map([...countries, ...reserveCountries]);

/** Attribute the old single daily point and totals to the last club's country. */
function upgrade(record?: Profile | Fan): Fan | undefined {
  if (!record || "byCountry" in record) return record;
  const lastCountry = storedCountries.get(record.club);
  if (!lastCountry) throw new Error("Unknown fan profile club");
  return { lastCountry, byCountry: { [lastCountry]: record } };
}

export class FanLimit extends Error {}
export class CookieRequired extends Error {}

// Count exact addresses. Collapse equivalent IPv6 spellings and IPv4-mapped addresses.
function address(ip?: string) {
  if (!ip || ip.includes("%")) return;
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) === 6) return new SocketAddress({ address: ip, family: "ipv6" }).address.replace(/^::ffff:/, "");
}

// The daily roster holds at most five opaque fields. Neither the network nor
// its member IDs can be matched across days using just the stored values.
function dailyNetwork(secret: string, day: number, ip: string, fanKey: string): Network {
  const key = createHmac("sha256", secret).update(`network:${day}:${ip}`).digest("hex");
  const supporter = createHmac("sha256", secret).update(`supporter:${key}:${fanKey}`).digest("hex");
  return { key, supporter };
}

export function isClaim(value: unknown): value is Claim {
  if (!value || typeof value !== "object" || !("clubId" in value) || !("season" in value) || !("day" in value)) return false;
  return typeof value.clubId === "number" && countries.has(value.clubId) &&
    typeof value.season === "number" && Number.isSafeInteger(value.season) && value.season > 0 &&
    Number.isSafeInteger(value.day);
}

function identity(browser: string | undefined, secret: string, claim?: Claim) {
  const sign = (id: string) => id + "." + createHmac("sha256", secret).update("fan:" + id).digest("base64url");
  if (browser && /^[\da-f-]{36}\.[\w-]{43}$/.test(browser) &&
      timingSafeEqual(Buffer.from(browser), Buffer.from(sign(browser.slice(0, 36))))) return browser;
  // Allow only GET to issue an identity. Browsers blocking cookies cannot post repeatedly.
  if (claim) throw new CookieRequired();
  return sign(randomUUID());
}

function rollover(season: Season, day: number, previous?: Season) {
  season = applyFoundingMoves(season);
  const archive: Season[] = [];
  while (season.startDay !== null && day >= season.startDay + SEASON_DAYS) {
    const final = withWeeklyBonuses(season, archive.at(-1) ?? previous, day);
    archive.push(final);
    season = advance(final);
  }
  return { season, archive };
}

// One atomic snapshot, daily claim and optional rollover. A rollover is computed in
// TypeScript from the previous snapshot using the same ranking rules as the UI.
// Check the season AND revision before archiving, so a concurrent last-minute point
// cannot be lost and two requests at midnight cannot advance the same season twice.
const script = `
local meta, counters, history, fan, rate, network, weeklyClubs = unpack(KEYS)
local now, day, duration, club, season, requestedDay, limit, initial, country, roundDays, memberIds, supporter, monday = unpack(ARGV)
local card = supporter == ""
local admitted = not card and redis.call("HGET", network, supporter)
local networkFull = not card and not admitted and redis.call("HLEN", network) >= ${DAILY_NETWORK_LIMIT}
local number = redis.call("HGET", meta, "number") or "1"
local start = redis.call("HGET", meta, "start")
local revision = redis.call("HGET", meta, "revision") or "0"
local function expired()
  return start and tonumber(day) >= tonumber(start) + tonumber(duration)
end
if expired() and ARGV[14] == number and ARGV[15] == revision then
  -- Archive the weekly breakdown separately so routine polling can skip older weeks.
  if ARGV[20] ~= "" then redis.call("HSET", history, "weeks:" .. number, ARGV[20]) end
  for i = 21, #ARGV do redis.call("HSET", history, tonumber(number) + i - 21, ARGV[i]) end
  number, start, revision = ARGV[16], ARGV[17], "0"
  redis.call("HSET", meta, "number", number, "start", start, "divisions", ARGV[18], "entries", ARGV[19], "revision", 0)
end
local conflict = ""
if club ~= "" and not expired() then
  local attempts = redis.call("INCR", rate)
  if attempts == 1 then redis.call("EXPIRE", rate, 60) end
  if attempts > tonumber(limit) then return "limited" end
  -- A pre-update profile belongs only to the country of its last club. The
  -- server supplies that country's IDs so migration and the check stay atomic.
  local prefix = country .. ":"
  local source = prefix
  if not redis.call("HGET", fan, prefix .. "day") then
    local legacy = redis.call("HGET", fan, "club")
    if legacy and string.find(memberIds, "," .. legacy .. ",", 1, true) then source = "" end
  end
  local previous = tonumber(redis.call("HGET", fan, source .. "day") or "-1")
  if season ~= number or requestedDay ~= day or previous > tonumber(day) or (start and tonumber(day) < tonumber(start)) then
    conflict = "stale"
  elseif previous == tonumber(day) then
    conflict = "point_already_given"
  elseif networkFull then
    conflict = "network_limit"
  else
    if not start then
      start = day
      redis.call("HSET", meta, "number", number, "start", day, "divisions", initial)
    end
    -- A separate daily hash keeps the roster's HLEN equal to the number of
    -- browsers. A second supporter still earns the league and cup point.
    local ttl = math.ceil((${DAY} - tonumber(now) % ${DAY}) / 1000)
    local weeklyCounted = not redis.call("HGET", weeklyClubs, club)
    local weeklyPrevious = ""
    if weeklyCounted then
      -- Keep the rollout boundary across seasons so untracked weeks never
      -- count as zero-point weeks in a club's first targets.
      if not redis.call("HGET", meta, "weeklyStart") then
        redis.call("HSET", meta, "weeklyStart", monday)
      end
      -- Reuse at most ten week slots per club. Only eligible points change
      -- the weekly tie-break time.
      local slot = math.floor((tonumber(monday) - tonumber(start) + 6) / 7)
      local key = "week:" .. slot .. ":" .. club
      local previousWeek = redis.call("HGET", meta, key) or ""
      local count = tonumber(string.match(previousWeek, "^" .. number .. ":(%d+):") or "0")
      weeklyPrevious = ":" .. (string.match(previousWeek, "^" .. number .. ":%d+:(%d+)$") or "0")
      redis.call("HSET", meta, key, number .. ":" .. (count + 1) .. ":" .. now)
      redis.call("HSET", weeklyClubs, club, 1)
      redis.call("EXPIRE", weeklyClubs, ttl)
    end
    local sequence = redis.call("HINCRBY", meta, "revision", 1)
    -- One field per club: season:points:last[:round1:round2:...]. A season
    -- change resets both the domestic total and the continental round scores.
    local prior = redis.call("HGET", counters, club) or ""
    local old = {}
    if string.match(prior, "^" .. number .. ":") then
      for v in string.gmatch(prior, ":(%d+)") do table.insert(old, tonumber(v)) end
    end
    local counter = {number, (old[1] or 0) + 1, now}
    if number ~= "1" then
      local current = math.floor((tonumber(day) - tonumber(start)) / tonumber(roundDays)) + 1
      for i = 1, tonumber(duration) / tonumber(roundDays) do
        counter[i + 3] = (old[i + 2] or 0) + (current == i and 1 or 0)
      end
    end
    redis.call("HSET", counters, club, table.concat(counter, ":"))
    -- The first extra key is this UTC hour. Keep the entire bucket until
    -- its last possible point is a day old, even during busy hours.
    redis.call("HSET", KEYS[8], "point:" .. number .. ":" .. sequence,
      table.concat({number, sequence, club, now, old[2] or 0}, ":") .. weeklyPrevious)
    redis.call("EXPIRE", KEYS[8], math.ceil((${DAY + HOUR} - tonumber(now) % ${HOUR}) / 1000))
    if not redis.call("HGET", meta, "trailStart") then redis.call("HSET", meta, "trailStart", now) end
    local streak = 1
    if previous == tonumber(day) - 1 then streak = tonumber(redis.call("HGET", fan, source .. "streak")) + 1 end
    local total = tonumber(redis.call("HGET", fan, source .. "total") or "0") + 1
    redis.call("HSET", fan, "lastCountry", country, prefix .. "day", day, prefix .. "club", club,
      prefix .. "streak", streak, prefix .. "total", total, prefix .. "weeklyCounted", weeklyCounted and 1 or 0)
    redis.call("EXPIRE", fan, 31536000)
    -- The first successful point admits this browser across every country.
    if not admitted then
      redis.call("HSET", network, supporter, 1)
      redis.call("EXPIRE", network, ttl)
    end
  end
end
local recent = {}
for i = 1, math.min(tonumber(number) - 1, 10) do
  local n = tonumber(number) - i
  local weekly = false
  -- A season's first targets need the previous season. Historical cards
  -- additionally need any season intersecting the requested week or its targets.
  local first = tonumber(start) - i * tonumber(duration)
  if i == 1 or (card and first < tonumber(monday) + 7 and first + tonumber(duration) > tonumber(monday) - ${TARGET_WEEKS * 7}) then
    weekly = redis.call("HGET", history, "weeks:" .. n)
  end
  recent[i] = {redis.call("HGET", history, n), weekly}
end
-- Only the home snapshot requests the hour keys. HGETALL order does not
-- matter: the reader walks the season revisions backwards.
local metadata = redis.call("HGETALL", meta)
if card and #KEYS > 7 and not expired() then
  for i = 8, #KEYS do
    local bucket = redis.call("HGETALL", KEYS[i])
    for j = 1, #bucket do table.insert(metadata, bucket[j]) end
  end
  -- Retain pre-upgrade points until the new log covers the whole window.
  local since = redis.call("HGET", meta, "trailStart")
  if not since or tonumber(since) > tonumber(now) - ${DAY} then
    for i = 0, ${legacySlots - 1} do
      local slot = "point:" .. i
      local record = redis.call("HGET", history, slot)
      if record then
        table.insert(metadata, slot)
        table.insert(metadata, record)
      end
    end
  end
end
return {conflict, metadata, redis.call("HGETALL", counters), recent,
  card and {} or redis.call("HGETALL", fan), networkFull and 1 or 0}`;

type Redis = { url: string; token: string; prefix: string };

function connection(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token && process.env.NODE_ENV === "development" && !process.env.VERCEL) return null;
  if (!url || !token || new URL(url).protocol !== "https:") throw new Error("Fan Leagues storage unavailable");
  switch (process.env.VERCEL_ENV) {
    case "production": return { url, token, prefix: "footsimu:prod:{polls}:fan-leagues:" };
    case "preview": return { url, token, prefix: "footsimu:uat:{polls}:fan-leagues:" };
    default: throw new Error("Unknown Fan Leagues environment");
  }
}

function fields(pairs: string[]): Record<string, string> {
  if (!Array.isArray(pairs) || pairs.length % 2 !== 0) throw new Error("Invalid Redis hash");
  const result: Record<string, string> = Object.create(null);
  for (let i = 0; i < pairs.length; i += 2) result[pairs[i]!] = pairs[i + 1]!;
  return result;
}

function currentSeason(meta: Record<string, string>, counters: string[]): Season {
  if (!Object.keys(meta).length) {
    if (counters.length) throw new Error("Missing season");
    return INITIAL_SEASON;
  }
  const number = Number(meta.number);
  const startDay = Number(meta.start);
  if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(startDay) || !meta.revision) {
    throw new Error("Invalid season");
  }
  if (meta.weeklyStart !== undefined && (!Number.isSafeInteger(+meta.weeklyStart) || monday(+meta.weeklyStart) !== +meta.weeklyStart)) {
    throw new Error("Invalid weekly start");
  }
  const points: Season["points"] = {};
  const last: Season["last"] = {};
  const weeks: NonNullable<Season["weeks"]> = {};
  for (const [field, value] of Object.entries(meta)) {
    if (!field.startsWith("week:")) continue;
    const [season, score, time] = value.split(":");
    if (season !== meta.number) continue;
    const [, slot, club] = field.split(":").map(Number);
    const week = monday(startDay) + slot! * 7;
    if (!club || !storedCountries.has(club) || !score || !Number.isSafeInteger(+score) || +score <= 0 ||
        !time || !Number.isSafeInteger(+time) || monday(Math.floor(+time / DAY)) !== week) {
      throw new Error("Invalid weekly score");
    }
    const tally = weeks[week] ??= { points: {}, last: {} };
    tally.points[club] = +score;
    tally.last[club] = +time;
  }
  const roundPoints: NonNullable<Season["roundPoints"]> = {};
  for (const [club, value] of Object.entries(fields(counters))) {
    const [season, score, time, ...rounds] = value.split(":");
    if (season !== meta.number) continue;
    if (!score || !time || !Number.isSafeInteger(+score) || !Number.isSafeInteger(+time)) throw new Error("Invalid counter");
    points[+club] = +score;
    last[+club] = +time;
    if (rounds.length) {
      const country = storedCountries.get(+club);
      if (!country || rounds.length !== SEASON_DAYS / roundDays(country) ||
          rounds.some(v => !Number.isSafeInteger(+v) || +v < 0)) throw new Error("Invalid round scores");
      roundPoints[+club] = rounds.map(Number);
    }
  }
  return {
    number, startDay, divisions: JSON.parse(meta.divisions!), points, last,
    ...(meta.weeklyStart && { weeklyStart: Math.min(+meta.weeklyStart, ...Object.keys(weeks).map(Number)) }),
    ...(Object.keys(weeks).length && { weeks }),
    ...(meta.entries && { entries: JSON.parse(meta.entries) }),
    ...(Object.keys(roundPoints).length && { roundPoints }),
  };
}

// Each accepted claim advances the revision exactly once, before adding any Monday prizes.
function pointCount(season: Season) {
  return Object.values(season.points).reduce((sum, points) => sum + points, 0);
}

/** Rewind only a contiguous suffix. A 24-hour window can include the end of
 * the preceding season, whose archived totals already include Monday prizes. */
function recentPoints(season: Season, prior: Season | undefined, slots: Record<string, string> | undefined, now: number) {
  if (!slots || season.startDay === null) return;
  const revision = pointCount(season);
  if (String(revision) !== slots.revision) return;
  const result: FanPoint[] = [];
  const cutoff = now - DAY;
  replay(season, revision, slots, cutoff, now, result);
  const boundary = season.startDay * DAY;
  if (result.length === revision && boundary > cutoff && prior?.number === season.number - 1) {
    const prizes = Object.values(prior.bonusPoints ?? {}).reduce((sum, n) => sum + n, 0);
    replay(prior, pointCount(prior) - prizes, slots, cutoff, boundary - 1, result);
  }
  return result.length ? result : undefined;
}

function replay(season: Season, revision: number, slots: Record<string, string>, cutoff: number, now: number, result: FanPoint[]) {
  if (season.startDay === null) return;
  const scores = new Map<string, { points: number; last: number }>();
  const start = season.startDay * DAY;
  for (let seq = revision; seq > 0; seq--) {
    const encoded = slots[`point:${season.number}:${seq}`] ?? slots["point:" + seq % legacySlots];
    if (!encoded || !/^\d+(:\d+){4,5}$/.test(encoded)) break;
    const [number, sequence, id, at, previous, weeklyPrevious] = encoded.split(":").map(Number);
    if (number !== season.number || sequence !== seq || !id || !storedCountries.has(id) ||
        !at || at <= cutoff || at < start || at > now || previous === undefined || previous > at) break;
    const week = monday(Math.floor(at / DAY));
    const weekly = season.weeks?.[week];
    const key = week + ":" + id;
    const total = scores.get(String(id)) ?? {
      points: (season.points[id] ?? 0) - (season.bonusPoints?.[id] ?? 0),
      // A prize exactly at rollover can supersede the final supporter timestamp.
      last: season.bonusPoints?.[id] && season.last[id] === start + SEASON_DAYS * DAY ? at : season.last[id] ?? 0,
    };
    const row = scores.get(key) ?? { points: weekly?.points[id] ?? 0, last: weekly?.last[id] ?? 0 };
    if (total.last !== at || !total.points || (total.points === 1 ? previous !== 0 : previous < start)) break;
    if (weeklyPrevious !== undefined) {
      if (row.last !== at || !row.points || weeklyPrevious > previous ||
          (row.points === 1 ? weeklyPrevious !== 0 : weeklyPrevious < Math.max(start, week * DAY))) break;
      scores.set(key, { points: row.points - 1, last: weeklyPrevious });
    } else if (row.last > previous || Math.floor(row.last / DAY) !== Math.floor(at / DAY)) break;
    scores.set(String(id), { points: total.points - 1, last: previous });
    result.push({ id, at, previous, ...(weeklyPrevious !== undefined && { weeklyPrevious }) });
    now = at;
  }
}

function readFan(personal: string[]): Fan | undefined {
  if (!personal.length) return;
  const data = fields(personal);
  function row(prefix: string): Profile {
    const profile = {
      day: Number(data[prefix + "day"]), club: Number(data[prefix + "club"]),
      streak: Number(data[prefix + "streak"]), total: Number(data[prefix + "total"]),
    };
    if (!Object.values(profile).every(Number.isSafeInteger)) throw new Error("Invalid fan profile");
    return data[prefix + "weeklyCounted"] === "0" ? { ...profile, weeklyCounted: false } : profile;
  }
  const legacy = data.club ? upgrade(row("")) : undefined;
  const byCountry = legacy?.byCountry ?? {};
  for (const country of COUNTRIES) {
    if (!data[country + ":day"]) continue;
    const profile = row(country + ":");
    if (storedCountries.get(profile.club) !== country) throw new Error("Invalid country");
    byCountry[country] = profile;
  }
  const lastCountry = COUNTRIES.find(c => c === data.lastCountry) ?? legacy?.lastCountry;
  if (!lastCountry || !byCountry[lastCountry]) throw new Error("Missing fan profile");
  return { lastCountry, byCountry };
}

async function shared({ url, token, prefix }: Redis, fanKey: string, network: Network, now: number, day: number, claim?: Claim, ip?: string, cardWeek?: number, includePoints = false): Promise<Snapshot> {
  const rate = createHmac("sha256", token).update(ip || fanKey).digest("hex");
  // Keep the old per-country counters out of the roster until they expire.
  const keys = ["season", "counters", "history", "fan:" + fanKey, "rate:" + rate,
    "supporters:" + network.key, "weekly-clubs:" + network.key].map(key => prefix + key);
  // Declare every key to EVAL. Writes use one bucket, polls use none.
  if (claim || includePoints) {
    const first = Math.floor((includePoints ? now - DAY : now) / HOUR);
    for (let hour = Math.floor(now / HOUR); hour >= first; hour--) keys.push(prefix + "points:" + hour);
  }
  const country = claim && countries.get(claim.clubId)!;
  const args = [now, day, SEASON_DAYS, claim?.clubId ?? "", claim?.season ?? "", claim?.day ?? "", limit,
    JSON.stringify(INITIAL_SEASON.divisions), country ?? "", country ? roundDays(country) : 0,
    country ? "," + INITIAL_SEASON.divisions[country].flat().join(",") + "," : "", network.supporter, cardWeek ?? monday(day)];
  let transition: (string | number)[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", script, keys.length, ...keys, ...args, ...transition]),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Fan Leagues storage unavailable");
    const { result } = await response.json();
    if (result === "limited") throw new FanLimit();
    if (!Array.isArray(result) || result.length !== 6) throw new Error("Invalid Fan Leagues response");
    const [error, metadata, counters, history, personal, full] = result;
    if (full !== 0 && full !== 1) throw new Error("Invalid network status");
    const meta = fields(metadata);
    const stored = currentSeason(meta, counters);
    const recent: Season[] = history.map(([season, scores]: [string, string | null]) => applyFoundingMoves({
      ...JSON.parse(season), ...(scores && { weeks: JSON.parse(scores) }),
    }));
    const next = rollover(stored, day, recent[0]);
    if (next.archive.length > 0) {
      // Skipped seasons contain no points. Only the first one can have weekly data.
      transition = [stored.number, meta.revision!, next.season.number, next.season.startDay!,
        JSON.stringify(next.season.divisions), JSON.stringify(next.season.entries), stored.weeks ? JSON.stringify(stored.weeks) : "",
        ...next.archive.map(({ weeks, ...s }) => JSON.stringify(s))];
      continue;
    }
    const fan = readFan(personal);
    const profile = country && fan?.byCountry[country];
    if (claim && !error && (profile?.day !== day || profile.club !== claim.clubId ||
        !next.season.points[claim.clubId] || !next.season.weeks?.[monday(day)]?.points[claim.clubId])) {
      throw new Error("Point was not confirmed");
    }
    return { season: withWeeklyBonuses(next.season, recent[0], day), history: recent, fan,
      // Redis revisions include discarded votes. Validate the original log before filtering.
      recent: includePoints ? recentPoints(stored, recent[0], meta, now)?.filter(p => countries.has(p.id)) : undefined,
      networkFull: full === 1, error: error || undefined };
  }
  throw new Error("Fan Leagues rollover in progress");
}

// Only a credential-free local dev server uses this cache. Synchronous read/modify/
// replace keeps requests serialized on that server and survives a dev restart.
type Local = {
  secret: string; season: Season; history: Season[]; profiles: Record<string, Profile | Fan>;
  slots?: Record<string, string>;
  networks?: { day: number; supporters: Record<string, string[]>; weeklyClubs?: Record<string, number[]> };
};
const path = ".next/cache/fan-leagues.json";
const limits = new Map<string, { count: number; until: number }>();
let testCache: string | undefined;

function persist(data: Local) {
  if (process.env.NODE_TEST_CONTEXT) {
    testCache = JSON.stringify(data);
    return;
  }
  mkdirSync(".next/cache", { recursive: true });
  writeFileSync(path + ".tmp", JSON.stringify(data));
  renameSync(path + ".tmp", path);
}

function loadLocal(): Local {
  if (testCache) return JSON.parse(testCache);
  if (!process.env.NODE_TEST_CONTEXT && existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  const data = { secret: randomUUID(), season: INITIAL_SEASON, history: [], profiles: {} };
  persist(data);
  return data;
}

function local(data: Local, fanKey: string, network: Network, now: number, day: number, claim?: Claim, includePoints = false): Snapshot {
  // A split week can still use the archived season’s opening divisions.
  data.history = data.history.map(applyFoundingMoves);
  const { season, archive } = rollover(data.season, day, data.history[0]);
  data.season = season;
  // Local snapshots are persisted as one file. Retire expired entries on
  // access and keep the previous season's last day through rollover.
  let pruned = false;
  if (data.slots) {
    if (archive.length) data.slots.revision = "0";
    for (const [key, record] of Object.entries(data.slots)) {
      if (key.startsWith("point:") && Number(record.split(":")[3]) <= now - DAY) {
        delete data.slots[key];
        pruned = true;
      }
    }
  }
  data.history.unshift(...archive.reverse());
  const newDay = data.networks && data.networks.day !== day;
  if (!data.networks?.supporters || newDay) data.networks = { day, supporters: {} };
  const supporters = data.networks.supporters[network.key] ?? [];
  const admitted = supporters.includes(network.supporter);
  const networkFull = !admitted && supporters.length >= DAILY_NETWORK_LIMIT;
  let fan = upgrade(data.profiles[fanKey]);
  if (fan && day - fan.byCountry[fan.lastCountry]!.day >= 365) fan = undefined;
  let error: FanState["error"];
  if (claim) {
    const country = countries.get(claim.clubId)!;
    const profile = fan?.byCountry[country];
    const rate = limits.get(fanKey);
    if (!rate || now >= rate.until) limits.set(fanKey, { count: 1, until: now + 60000 });
    else if (++rate.count > limit) throw new FanLimit();
    if (claim.season !== season.number || claim.day !== day || (profile && profile.day > day) ||
        (season.startDay !== null && day < season.startDay)) error = "stale";
    else if (profile?.day === day) error = "point_already_given";
    else if (networkFull) error = "network_limit";
    else {
      if (season.startDay === null) data.season = structuredClone(season);
      data.season.startDay ??= day;
      const previous = data.season.last[claim.clubId] ?? 0;
      data.season.points[claim.clubId] = (data.season.points[claim.clubId] ?? 0) + 1;
      data.season.last[claim.clubId] = now;
      const weeklyClubs = data.networks.weeklyClubs ??= {};
      const credited = weeklyClubs[network.key] ??= [];
      const weeklyCounted = !credited.includes(claim.clubId);
      const record = [season.number, pointCount(data.season), claim.clubId, now, previous];
      if (weeklyCounted) {
        credited.push(claim.clubId);
        const weeks = data.season.weeks ??= {};
        data.season.weeklyStart ??= Math.min(monday(day), ...Object.keys(weeks).map(Number));
        const week = weeks[monday(day)] ??= { points: {}, last: {} };
        record.push(week.last[claim.clubId] ?? 0);
        week.points[claim.clubId] = (week.points[claim.clubId] ?? 0) + 1;
        week.last[claim.clubId] = now;
      }
      const slots = data.slots ??= {};
      slots.revision = String(record[1]);
      slots[`point:${season.number}:${record[1]}`] = record.join(":");
      if (season.number > 1) {
        const days = roundDays(country);
        const rounds = data.season.roundPoints ??= {};
        const scores = rounds[claim.clubId] ??= Array<number>(SEASON_DAYS / days).fill(0);
        const index = Math.floor((day - data.season.startDay) / days);
        scores[index] = scores[index]! + 1;
      }
      fan ??= { lastCountry: country, byCountry: {} };
      fan.lastCountry = country;
      fan.byCountry[country] = {
        day, club: claim.clubId, total: (profile?.total ?? 0) + 1,
        streak: profile?.day === day - 1 ? profile.streak + 1 : 1,
        weeklyCounted,
      };
      data.profiles[fanKey] = fan;
      if (!admitted) data.networks.supporters[network.key] = [...supporters, network.supporter];
    }
  }
  if (pruned || newDay || archive.length || (claim && !error)) persist(data);
  return { season: withWeeklyBonuses(data.season, data.history[0], day), history: data.history.slice(0, 10),
    recent: includePoints ? recentPoints(data.season, data.history[0], data.slots, now) : undefined, fan, networkFull, error };
}

/** Render cards from public scores. No browser identity or personal profile is needed. */
export async function fanCardState(week?: number, includePoints = week === undefined): Promise<Pick<Snapshot, "season" | "history" | "recent"> & { now: number }> {
  const store = connection();
  const now = Date.now();
  const day = Math.floor(now / DAY);
  const guest = { key: "", supporter: "" };
  const { season, history, recent } = store
    ? await shared(store, "", guest, now, day, undefined, undefined, week, includePoints)
    : local(loadLocal(), "", guest, now, day, undefined, includePoints);
  // Only launch weeks can use fewer observations. A missing season at the
  // archive boundary cannot be treated as weeks of zero supporter activity.
  const oldest = history.at(-1) ?? season;
  if (week !== undefined && oldest.number > 1 && oldest.startDay !== null && oldest.startDay > week - TARGET_WEEKS * 7) {
    return { season: { ...season, weeks: undefined }, history: [], now };
  }
  return { season, history, now, ...(week === undefined && recent && { recent }) };
}

/** Include the live week, the last completed one, and all weeks needed for both targets. */
function recentWeeks({ weeks, ...season }: Season, current: number): Season {
  if (!weeks) return season;
  const recent: NonNullable<Season["weeks"]> = {};
  for (let i = 0; i <= TARGET_WEEKS + 1; i++) {
    const start = current - i * 7;
    const week = weeks[start];
    if (week) recent[start] = week;
  }
  return Object.keys(recent).length ? { ...season, weeks: recent } : season;
}

export async function fanState(browser?: string, claim?: Claim, ip?: string) {
  if (claim && !isClaim(claim)) throw new Error("Invalid claim");
  const store = connection();
  const dev = store ? null : loadLocal();
  const secret = store ? createHmac("sha256", store.token).update(store.prefix).digest("hex") : dev!.secret;
  const signed = identity(browser, secret, claim);
  const fanKey = createHash("sha256").update(signed).digest("hex");
  const now = Date.now();
  const day = Math.floor(now / DAY);
  // Local dev simulates one shared connection. Deployed writes require Vercel's
  // trusted address, even if the browser presents a valid signed cookie.
  const client = address(ip) ?? (dev ? "127.0.0.1" : undefined);
  if (claim && !client) throw new Error("Missing client address");
  const network = dailyNetwork(secret, day, client ?? "unknown", fanKey);
  const { season, history, fan, networkFull, error } = store
    ? await shared(store, fanKey, network, now, day, claim, client)
    : local(dev!, fanKey, network, now, day, claim);
  const support: FanState["support"] = {};
  for (const country of COUNTRIES) {
    const profile = fan?.byCountry[country];
    if (profile && countries.has(profile.club)) support[country] = {
      today: profile.day === day ? profile.club : null,
      ...(profile.day === day && profile.weeklyCounted === false && { weeklyCounted: false }),
      streak: profile.day >= day - 1 ? profile.streak : 0,
      total: profile.total,
      favorite: profile.club,
    };
  }
  const current = monday(day);
  const state: FanState = {
    season: recentWeeks(season, current), history: history.map(s => recentWeeks(s, current)),
    now, error, support, lastCountry: fan?.lastCountry ?? null,
    networkFull, networkLimited: networkFull ? [...COUNTRIES] : [],
  };
  return { state, identity: signed };
}
