import { createHash, createHmac } from "node:crypto";
import { BATTLES, battleRound, battleShares, battleSides, type Battle, type BattleRound } from "../config/battles.ts";
import { POLLS, type PollStates } from "../config/polls.ts";
import { battleManifest, openRecord, saveRecord } from "./battleHistory.ts";

// The existing wire field clubId identifies a club, player or binary option within its ballot.
export type Ballot = { pollId: string; clubId: number; week?: number };
export function isBallot(value: unknown, weekly = false): value is Ballot {
  if (!value || typeof value !== "object" || !("pollId" in value) || !("clubId" in value)) return false;
  if (weekly !== ("week" in value)) return false;
  if ("week" in value && !Number.isSafeInteger(value.week)) return false;
  const poll = (weekly ? BATTLES : POLLS).find(p => p.id === value.pollId);
  if (!poll) return false;
  const options = poll.kind === "binary" ? poll.options : poll.kind === "players" ? poll.players : poll.clubs;
  return options.some(option => option.id === value.clubId);
}

const limit = 30; // submissions per minute, including changes and repeated clicks
export class VoteLimit extends Error {}
export class WeekChanged extends Error {}

// Two Redis hashes per poll: one field per browser, one counter per choice.
// HLEN is the total, so even a retried POST cannot increment it a second time.
// One script makes the read, optional change and returned standings atomic.
// KEYS: rate key, pairs (votes, counts), then weekly history for battles.
// ARGV: target (0 for read), club, rate limit, optional week/manifest/poll ID/deadline,
// then this browser's different identifier for each poll.
function votingScript(weekly: boolean) {
  return `
local target = tonumber(ARGV[1])
local offset = ${weekly ? 7 : 3}
${weekly ? openRecord : ""}
if target > 0 then
  local attempts = redis.call("INCR", KEYS[1])
  if attempts == 1 then redis.call("EXPIRE", KEYS[1], 60) end
  if attempts > tonumber(ARGV[3]) then return "limited" end
  local votes, counts = KEYS[target*2], KEYS[target*2+1]
  local voter, club = ARGV[offset+target], ARGV[2]
  local previous = redis.call("HGET", votes, voter)
  if previous ~= club then
    if previous then redis.call("HINCRBY", counts, previous, -1) end
    redis.call("HINCRBY", counts, club, 1)
    redis.call("HSET", votes, voter, club)
  end
end
local rows = {}
for i = 1, (#KEYS-${weekly ? 2 : 1})/2 do
  local votes = KEYS[i*2]
  local row = {redis.call("HLEN", votes)}
  local voter = ARGV[offset+i]
  local vote = voter and redis.call("HGET", votes, voter)
  if vote then
    row[2] = vote
    row[3] = redis.call("HGETALL", KEYS[i*2+1])
  end
  rows[i] = row
end
${weekly ? saveRecord : ""}
return rows`;
}

// Both builds run with NODE_ENV=production. Only Vercel's runtime environment
// selects the Redis keys. Keep the shared hash tag for the multi-key EVAL.
function pollPrefix() {
  switch (process.env.VERCEL_ENV) {
    case "production": return "footsimu:prod:{polls}:";
    case "preview": return "footsimu:uat:{polls}:";
    default: throw new Error("Unknown poll storage environment");
  }
}

// Only for a local dev server without credentials. Never fall back on a failed Redis request.
// Dev routes load separate bundles. Keep their in-memory ballots together.
type LocalVotes = Map<string, Map<string, number>>;
const dev = globalThis as typeof globalThis & { footsimuVotes?: LocalVotes; battleStart?: number };
const localVotes: LocalVotes = dev.footsimuVotes ??= new Map();
const localLimits = new Map<string, { until: number; count: number }>();
function local(ids: string[], scope: string, voter?: string, ballot?: Ballot): PollStates {
  if (voter && ballot) {
    const now = Date.now();
    let window = localLimits.get(voter);
    if (!window || window.until <= now) {
      window = { until: now + 60_000, count: 0 };
      localLimits.set(voter, window);
    }
    if (++window.count > limit) throw new VoteLimit();
    const key = scope + ballot.pollId;
    const votes = localVotes.get(key) ?? new Map<string, number>();
    votes.set(voter, ballot.clubId);
    localVotes.set(key, votes);
  }
  return Object.fromEntries(ids.map(id => {
    const votes = localVotes.get(scope + id);
    if (!votes) return [id, { total: 0 }];
    const vote = voter ? votes.get(voter) : undefined;
    if (vote === undefined) return [id, { total: votes.size }];
    const counts: Record<number, number> = {};
    for (const club of votes.values()) counts[club] = (counts[club] ?? 0) + 1;
    return [id, { total: votes.size, vote, counts }];
  }));
}

function localOnly() {
  return !process.env.UPSTASH_REDIS_REST_URL && !process.env.UPSTASH_REDIS_REST_TOKEN &&
    process.env.NODE_ENV === "development" && !process.env.VERCEL;
}

async function redis(command: (string | number)[]) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || new URL(url).protocol !== "https:") throw new Error("Poll storage unavailable");
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Poll storage unavailable");
  return (await response.json()).result;
}

// One immutable timestamp per environment, shared by every visitor and server.
// EVAL keeps simultaneous cold starts from choosing different deadlines.
const activateLegends = `
local activated = redis.call("HGET", KEYS[1], "legends")
if activated then return activated end
redis.call("HSET", KEYS[1], "legends", ARGV[1])
return ARGV[1]`;
const activations = new Map<string, number>();

export async function currentBattleRound(): Promise<BattleRound> {
  const local = localOnly();
  const key = local ? "local" : pollPrefix() + "battles:clock";
  let activated = activations.get(key);
  if (activated === undefined) {
    const now = Date.now();
    activated = local ? (dev.battleStart ??= now) : Number(await redis(["EVAL", activateLegends, 1, key, now]));
    if (!Number.isSafeInteger(activated) || activated <= 0) throw new Error("Invalid battle clock");
    activations.set(key, activated);
  }
  return battleRound(activated);
}

type PollRequest = { voter?: string; ballot?: Ballot; ip?: string; round?: BattleRound };

// Preview crawlers have no voter cookie. Read just the two counters atomically,
// leaving the ballot API's vote-before-results behaviour intact.
export async function battleScore(battle: Battle, locale: string) {
  try {
    const { week, deadline } = await currentBattleRound();
    const key = `battles:${week}:${battle.id}`;
    const [a, b] = battleSides(battle);
    let counts: unknown;
    if (localOnly()) {
      const votes = [...(localVotes.get(key)?.values() ?? [])];
      counts = [a, b].map(side => votes.filter(id => id === side.id).length);
    } else {
      // Both deployment ACLs allow EVAL and HGET, but not HMGET (docs/POLLS.md).
      counts = await redis(["EVAL", `
        return {redis.call("HGET", KEYS[1], ARGV[1]) or "0",
                redis.call("HGET", KEYS[1], ARGV[2]) or "0"}`,
        1, pollPrefix() + key + ":counts", a.id, b.id]);
    }
    if (!Array.isArray(counts) || counts.length !== 2 || Date.now() >= deadline) return;
    const left = Number(counts[0]);
    const right = Number(counts[1]);
    if (![left, right].every(n => Number.isSafeInteger(n) && n >= 0)) return;
    const shares = battleShares(battle, { total: left + right, counts: { [a.id]: left, [b.id]: right } });
    const format = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return shares.map(value => format.format(value));
  } catch {
    // A storage outage should still leave a shareable matchup, without a made-up score.
    return undefined;
  }
}

/** No week selects the season-long leagues. Only the server chooses the current battle week. */
export async function pollStates({ voter, ballot, ip, round }: PollRequest = {}): Promise<PollStates> {
  const week = round?.week;
  const weekly = round !== undefined;
  if (ballot && (!voter || !isBallot(ballot, weekly) || ballot.week !== week)) throw new Error("Invalid ballot");
  if (round && Date.now() >= round.deadline) throw new WeekChanged();
  const ids: string[] = (weekly ? BATTLES : POLLS).map(p => p.id);
  const scope = weekly ? `battles:${week}:` : "";
  if (localOnly()) return local(ids, scope, voter, ballot);
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!token) throw new Error("Poll storage unavailable");

  const prefix = pollPrefix();
  const pollKeys = ids.flatMap(id => [prefix + scope + id + ":votes", prefix + scope + id + ":counts"]);
  const rateId = ballot ? createHmac("sha256", token).update(ip || voter!).digest("hex") : "";
  const keys = [prefix + "rate:" + rateId, ...pollKeys];
  if (weekly) keys.push(prefix + "battles:history");
  const voters = voter ? ids.map(id => createHash("sha256").update(scope + id + ":" + voter).digest("hex")) : [];
  const target = ballot ? 1 + ids.indexOf(ballot.pollId) : 0;
  const command = ["EVAL", votingScript(weekly), keys.length, ...keys, target, ballot?.clubId ?? "", limit];
  function run(manifest = "") {
    const args = round ? [round.week, manifest, ballot?.pollId ?? "", new Date(round.deadline).toISOString()] : [];
    return redis([...command, ...args, ...voters]);
  }
  let result = await run();
  if (round && result === "manifest") {
    if (Date.now() >= round.deadline) throw new WeekChanged();
    result = await run(JSON.stringify(battleManifest(round)));
  }
  if (result === "closed") throw new WeekChanged();
  if (result === "limited") throw new VoteLimit();
  if (!Array.isArray(result) || result.length !== ids.length) throw new Error("Invalid poll results");
  return Object.fromEntries(ids.map((id, i) => {
    const [total, club, pairs] = result[i];
    if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid vote total");
    if (!voter || !club) return [id, { total }];
    const counts: Record<number, number> = {};
    for (let j = 0; j < pairs.length; j += 2) counts[Number(pairs[j])] = Number(pairs[j + 1]);
    return [id, { total, vote: Number(club), counts }];
  }));
}
