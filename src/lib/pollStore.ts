import { createHash, createHmac } from "node:crypto";
import { BATTLES } from "../config/battles.ts";
import { POLLS, type PollStates } from "../config/polls.ts";

export type Ballot = { pollId: string; clubId: number; week?: number };
export function isBallot(value: unknown, weekly = false): value is Ballot {
  if (!value || typeof value !== "object" || !("pollId" in value) || !("clubId" in value)) return false;
  if (weekly !== ("week" in value)) return false;
  if ("week" in value && !Number.isSafeInteger(value.week)) return false;
  const poll = (weekly ? BATTLES : POLLS).find(p => p.id === value.pollId);
  return !!poll?.clubs.some(c => c.id === value.clubId);
}

const limit = 30; // submissions per minute, including changes and repeated clicks
export class VoteLimit extends Error {}

// Two Redis hashes per poll: one field per browser, one counter per club.
// HLEN is the total, so even a retried POST cannot increment it a second time.
// One script makes the read, optional change and returned standings atomic.
// KEYS: rate key, then pairs (votes, counts). ARGV: target index (0 for read),
// club id, rate limit, then this browser's different identifier for each poll.
const script = `
local target = tonumber(ARGV[1])
if target > 0 then
  local attempts = redis.call("INCR", KEYS[1])
  if attempts == 1 then redis.call("EXPIRE", KEYS[1], 60) end
  if attempts > tonumber(ARGV[3]) then return "limited" end
  local votes, counts = KEYS[target*2], KEYS[target*2+1]
  local voter, club = ARGV[3+target], ARGV[2]
  local previous = redis.call("HGET", votes, voter)
  if previous ~= club then
    if previous then redis.call("HINCRBY", counts, previous, -1) end
    redis.call("HINCRBY", counts, club, 1)
    redis.call("HSET", votes, voter, club)
  end
end
local rows = {}
for i = 1, (#KEYS-1)/2 do
  local votes = KEYS[i*2]
  local row = {redis.call("HLEN", votes)}
  local voter = ARGV[3+i]
  local vote = voter and redis.call("HGET", votes, voter)
  if vote then
    row[2] = vote
    row[3] = redis.call("HGETALL", KEYS[i*2+1])
  end
  rows[i] = row
end
return rows`;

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
const localVotes = new Map<string, Map<string, number>>();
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

type PollRequest = { voter?: string; ballot?: Ballot; ip?: string; week?: number };

/** No week selects the season-long leagues. Only the server chooses the current battle week. */
export async function pollStates({ voter, ballot, ip, week }: PollRequest = {}): Promise<PollStates> {
  const weekly = week !== undefined;
  if (ballot && (!voter || !isBallot(ballot, weekly) || ballot.week !== week)) throw new Error("Invalid ballot");
  const ids: string[] = (weekly ? BATTLES : POLLS).map(p => p.id);
  const scope = weekly ? `battles:${week}:` : "";
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token && process.env.NODE_ENV === "development" && !process.env.VERCEL) return local(ids, scope, voter, ballot);
  if (!url || !token || new URL(url).protocol !== "https:") throw new Error("Poll storage unavailable");

  const prefix = pollPrefix();
  const pollKeys = ids.flatMap(id => [prefix + scope + id + ":votes", prefix + scope + id + ":counts"]);
  const rateId = ballot ? createHmac("sha256", token).update(ip || voter!).digest("hex") : "";
  const keys = [prefix + "rate:" + rateId, ...pollKeys];
  const voters = voter ? ids.map(id => createHash("sha256").update(scope + id + ":" + voter).digest("hex")) : [];
  const target = ballot ? 1 + ids.indexOf(ballot.pollId) : 0;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", script, keys.length, ...keys, target, ballot?.clubId ?? "", limit, ...voters]),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Poll storage unavailable");
  const { result } = await response.json();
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
