import en from "../../messages/en.json" with { type: "json" };
import es from "../../messages/es.json" with { type: "json" };
import pt from "../../messages/pt.json" with { type: "json" };
import { BATTLES, featuredBattle, weekDeadline } from "../config/battles.ts";

// Persist the wording and sides as they were when voting opened. A later
// translation edit, new rotation or club rename must not rewrite a past poll.
export function battleManifest(week: number) {
  const featured = featuredBattle(week);
  return {
    version: 1,
    week,
    opensAt: new Date(weekDeadline(week - 1)).toISOString(),
    closesAt: new Date(weekDeadline(week)).toISOString(),
    battles: BATTLES.map(({ id, country, clubs }) => ({
      id, country, featured: id === featured.id,
      clubs: clubs.map(({ id, name }) => ({ id, name })),
      labels: Object.fromEntries(Object.entries({ en, pt, es }).map(([locale, { Battles }]) => {
        const key = id as keyof typeof Battles.names;
        return [locale, { name: Battles.names[key], question: Battles.questions[key] }];
      })),
    })),
  };
}

// These two fragments run inside the same Redis EVAL as the ballot. The
// history hash has a "latest" cursor and one self-contained JSON field per
// week. On idle weeks there is no midnight process that can miss the cutoff.
export const openRecord = `
local history, week = KEYS[#KEYS], ARGV[4]
local latest = tonumber(redis.call("HGET", history, "latest"))
if latest and latest > tonumber(week) then return "closed" end
local opening = not latest or latest < tonumber(week)
local record
if opening then
  -- Only fetch the manifest on first access. No writes or rate charges yet.
  if ARGV[5] == "" then return "manifest" end
  record = cjson.decode(ARGV[5])
elseif target > 0 then
  record = cjson.decode(redis.call("HGET", history, week))
end
if target > 0 then
  local battle = record.battles[target]
  if not battle or battle.id ~= ARGV[6] or
     (battle.clubs[1].id ~= tonumber(ARGV[2]) and battle.clubs[2].id ~= tonumber(ARGV[2])) then
    return "closed"
  end
end
`;

export const saveRecord = `
if record then
  -- Seed every matchup from the existing counters, including votes cast
  -- before this code shipped. Subsequently only the voted battle changes.
  for i, battle in ipairs(record.battles) do
    if opening or i == target then
      local counts = KEYS[i*2+1]
      local a, b = battle.clubs[1], battle.clubs[2]
      a.votes = tonumber(redis.call("HGET", counts, a.id) or "0")
      b.votes = tonumber(redis.call("HGET", counts, b.id) or "0")
      battle.total = a.votes + b.votes
      if battle.total ~= rows[i][1] then return "invalid_counts" end
      battle.margin = math.abs(a.votes - b.votes)
      battle.winnerId = nil
      if battle.total == 0 then
        battle.outcome = "no_votes"
      elseif battle.margin == 0 then
        battle.outcome = "draw"
      else
        battle.outcome = "win"
        battle.winnerId = a.votes > b.votes and a.id or b.id
      end
    end
  end
  redis.call("HSET", history, "latest", week, week, cjson.encode(record))
end
`;
