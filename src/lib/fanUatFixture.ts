import { FAN_LEAGUES, INITIAL_SEASON } from "../config/fanLeagues.ts";
import { DAY } from "./fanLeagueState.ts";
import { monday } from "./fanWeeks.ts";

// Synthetic aggregate scores only. Never create supporter identities or limits.
export function fixture(now: number) {
  const start = monday(Math.floor(now / DAY)) - 28;
  const weeks: Record<string, string> = {};
  const counters: Record<string, string> = {};
  let revision = 0;
  let seed = 271828;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const big = new Set(("Arsenal|Liverpool|Man United|Man City|Chelsea|Barcelona|Real Madrid|Atlético|Bayern|Dortmund|Juventus|Inter|Milan|Napoli|Roma|PSG|Marseille|Lyon|Fenerbahce|Galatasaray|Besiktas|Ajax|PSV|Feyenoord|Flamengo|Palmeiras|São Paulo|Corinthians|Boca|River Plate|River|Peñarol|Nacional|Atl. Nacional|Millonarios|América Cali").split("|"));
  const portugal: Record<string, number[]> = {
    Benfica: [151, 143, 157, 149, 63], Porto: [116, 124, 123, 117, 52],
    Sporting: [122, 119, 118, 158, 55], Braga: [45, 49, 47, 51, 29],
    "Rio Ave": [14, 18, 16, 16, 10], "Casa Pia": [15, 14, 12, 16, 8],
    "V. Guimarães": [42, 45, 48, 44, 19], Famalicão: [32, 34, 31, 35, 16],
  };
  for (const { country, clubs } of FAN_LEAGUES) {
    const [top, lower] = INITIAL_SEASON.divisions[country];
    for (const { id, shortName } of clubs) {
      const tier = lower.includes(id);
      const index = (tier ? lower : top).indexOf(id);
      const por = country === "POR" && !tier;
      const base = tier ? 4 + 26 * rand() ** 2 : por ? 13 + rand() * 15
        : big.has(shortName) ? 115 + rand() * 165 : 14 + 66 * rand() ** 2;
      let total = 0, last = 0;
      for (let slot = 0; slot < 5; slot++) {
        const from = (start + 7 * slot) * DAY;
        const span = Math.min(now - 60000 - from, 7 * DAY);
        const surge = !por && (index + slot * 3 + country.charCodeAt(0)) % 17 === 0;
        const factor = slot === 4 ? (por ? 0.22 + rand() * 0.13 : 0.17 + rand() * 0.25)
          : por ? 0.89 + 0.20 * rand() : 0.78 + rand() * 0.44;
        const score = (por && portugal[shortName]?.[slot]) || Math.round(base * factor * (surge ? 1.85 : 1));
        if (!score || (slot === 4 && tier && index % 11 === 8)) continue;
        last = Math.floor(from + span * rand() ** (1 / score));
        weeks["week:" + slot + ":" + id] = "1:" + score + ":" + last;
        total += score + Math.floor(score * rand() * 0.085);
      }
      counters[id] = "1:" + total + ":" + last;
      revision += total;
    }
  }
  return { meta: { number: 1, start, weeklyStart: start, divisions: JSON.stringify(INITIAL_SEASON.divisions), revision, ...weeks }, counters };
}

export const initialize = `
if redis.call("EXISTS", KEYS[1], KEYS[2], KEYS[3]) ~= 0 then return 0 end
local fixture = cjson.decode(ARGV[1])
local function put(key, data)
  local batch = {}
  for field, value in pairs(data) do
    table.insert(batch, field)
    table.insert(batch, value)
    if #batch == 400 then redis.call("HSET", key, unpack(batch)) batch = {} end
  end
  if #batch > 0 then redis.call("HSET", key, unpack(batch)) end
end
put(KEYS[1], fixture.meta)
put(KEYS[2], fixture.counters)
return 1`;
