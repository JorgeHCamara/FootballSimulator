// Backfill only the four missing completed weeks for the club with a live vote.
export const thirdDivisionScores = (_now: number) => [28, 1796595000000, 32, 1797196500000, 30, 1797798000000, 27, 1798399500000];

export const fill = `
local meta, counters = KEYS[1], KEYS[2]
if redis.call("HGET", meta, "number") ~= "1" or redis.call("HGET", meta, "start") ~= "20787" then return 0 end
local prior = redis.call("HGET", counters, "397") or ""
local points, last = string.match(prior, "^1:(%d+):(%d+)$")
if not points or not redis.call("HGET", meta, "week:4:397") then return 0 end
for w = 0, 3 do
  if redis.call("HGET", meta, "week:" .. w .. ":397") then return 0 end
end
local total = 0
for w = 0, 3 do
  local j = 1 + 2*w
  total = total + tonumber(ARGV[j])
  redis.call("HSET", meta, "week:" .. w .. ":397", "1:" .. ARGV[j] .. ":" .. ARGV[j+1])
end
redis.call("HSET", counters, "397", "1:" .. (tonumber(points) + total) .. ":" .. last)
redis.call("HINCRBY", meta, "revision", total)
return total`;
