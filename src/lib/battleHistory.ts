import en from "../../messages/en.json" with { type: "json" };
import es from "../../messages/es.json" with { type: "json" };
import pt from "../../messages/pt.json" with { type: "json" };
import { BATTLES, battleSides, featuredBattle, type BattleRound } from "../config/battles.ts";

// Persist the wording and sides as they were when voting opened. A later
// translation edit, new rotation or club rename must not rewrite a past poll.
export function battleManifest({ week, opened, deadline }: BattleRound) {
  return {
    version: 1,
    week,
    opensAt: new Date(opened).toISOString(),
    closesAt: new Date(deadline).toISOString(),
    battles: BATTLES.map(battle => {
      const { id, country } = battle;
      const sides = battleSides(battle).map(({ id, name }) => ({ id, name }));
      return {
        id, country, featured: battle === featuredBattle(week, battle.kind ?? "clubs"),
        ...(battle.kind === "players" ? { kind: battle.kind, nation: battle.nation, players: sides } : { clubs: sides }),
        labels: Object.fromEntries(Object.entries({ en, pt, es }).map(([locale, { Battles, Countries }]) => {
          const name = battle.kind === "players" ? Countries[battle.nation] : Battles.names[id as keyof typeof Battles.names];
          return [locale, { name, question: Battles.questions[id as keyof typeof Battles.questions] }];
        })),
      };
    }),
  };
}

// These two fragments run inside the same Redis EVAL as the ballot. The
// history hash has a "latest" cursor and one self-contained JSON field per
// week. On idle weeks there is no midnight process that can miss the cutoff.
export const openRecord = `
local history, week = KEYS[#KEYS], ARGV[4]
local latest = tonumber(redis.call("HGET", history, "latest"))
if latest and latest > tonumber(week) then return "closed" end
local record = latest == tonumber(week) and cjson.decode(redis.call("HGET", history, week))
local existing = record and #record.battles or 0
local size = (#KEYS - 2) / 2
local extended = record and record.closesAt < ARGV[7]
if extended then record.closesAt = ARGV[7] end
if existing < size then
  -- A new week or an append-only rollout midweek. Ask before charging a
  -- submission, then recheck the stored record on retry in case another
  -- request has already added the ballots.
  if ARGV[5] == "" then return "manifest" end
  local manifest = cjson.decode(ARGV[5])
  if #manifest.battles ~= size then return "invalid_manifest" end
  if record then
    for i, battle in ipairs(record.battles) do
      if battle.id ~= manifest.battles[i].id then return "invalid_manifest" end
    end
    -- Keep the original spotlight in each open section. A newly launched
    -- section can still have its own featured battle in the current week.
    local featured = {}
    for _, battle in ipairs(record.battles) do
      if battle.featured then featured[battle.kind or "clubs"] = true end
    end
    for i = existing + 1, size do
      local added = manifest.battles[i]
      if featured[added.kind or "clubs"] then added.featured = false end
      record.battles[i] = manifest.battles[i]
    end
  else
    record = manifest
  end
end
if target > 0 then
  local battle = record.battles[target]
  if not battle or battle.id ~= ARGV[6] then return "closed" end
  local sides = battle.players or battle.clubs
  if sides[1].id ~= tonumber(ARGV[2]) and sides[2].id ~= tonumber(ARGV[2]) then
    return "closed"
  end
end
`;

export const saveRecord = `
if existing < size or target > 0 or extended then
  -- Seed only newly opened matchups. Existing ballots change on a vote.
  for i, battle in ipairs(record.battles) do
    if i > existing or i == target then
      local counts = KEYS[i*2+1]
      local sides = battle.players or battle.clubs
      local a, b = sides[1], sides[2]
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
