// Temporary UAT aggregate data, ordered oldest week to live week.
const scores: Record<number, number[]> = {
  397: [28,32,30,27,13], 346: [19,24,22,20,9], 387: [30,26,33,49,15],
  3129: [7,8,6,9,4], 2567: [6,5,7,6,2], 351: [11,14,10,12,5],
  279: [15,18,16,14,6], 335: [27,32,31,29,14], 375: [68,74,60,66,29],
  309: [12,16,13,15,10], 301: [34,40,38,35,17], 304: [13,10,14,12,4],
  390: [9,11,10,8,3], 340: [21,25,22,24,16], 311: [17,22,18,19,7],
  342: [18,14,16,20,8], 307: [35,30,32,29,18], 338: [24,27,25,22,11],
  399: [55,60,48,52,26], 285: [8,10,12,9,4], 400: [17,20,19,18,12],
  350: [20,23,19,18,9], 3802: [16,19,15,16,10], 344: [10,12,11,9,6],
  9965: [32,35,31,36,16], 64052: [16,20,18,15,10], 20164: [8,10,7,9,4],
  6196: [15,19,18,17,11], 40387: [5,7,6,5,2], 63524: [26,28,24,42,15],
  63843: [10,13,11,12,5], 20062: [13,16,14,12,6], 59879: [30,34,33,29,14],
  35322: [6,5,7,8,2], 6277: [19,22,20,21,14], 900000027: [7,9,8,6,3],
  20024: [37,44,40,39,19], 64742: [11,9,13,10,4], 20043: [12,16,15,13,6],
  17325: [12,14,15,11,9], 20017: [59,68,64,57,32], 9460: [17,19,16,20,13],
  20065: [10,14,12,13,5], 20379: [9,10,8,12,4],
};

export function thirdDivisionScores(now: number) {
  return Object.entries(scores).flatMap(([id, weeks]) => [
    id, ...weeks.flatMap((points, i) => {
      const start = (20787 + i * 7) * 86400000;
      const end = Math.min(start + 604800000, now - 60000);
      const gap = (end - start) / points * (0.1 + ((Number(id) * 71 + i * 457) % 997) / 997);
      return [points, Math.floor(end - gap)];
    }),
  ]);
}

export const fill = `
local meta, counters = KEYS[1], KEYS[2]
if redis.call("HGET", meta, "number") ~= "1" or redis.call("HGET", meta, "start") ~= "20787" then return 0 end
local added = 0
for i = 1, #ARGV, 11 do
  local id = ARGV[i]
  local empty = not redis.call("HGET", counters, id)
  for w = 0, 4 do
    if redis.call("HGET", meta, "week:" .. w .. ":" .. id) then empty = false end
  end
  if empty then
    local total = 0
    for w = 0, 4 do
      local j = i + 1 + 2*w
      total = total + tonumber(ARGV[j])
      redis.call("HSET", meta, "week:" .. w .. ":" .. id, "1:" .. ARGV[j] .. ":" .. ARGV[j+1])
    end
    redis.call("HSET", counters, id, "1:" .. total .. ":" .. ARGV[i+10])
    added = added + total
  end
end
if added > 0 then redis.call("HINCRBY", meta, "revision", added) end
return added`;
