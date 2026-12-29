# Fan Leagues

Each public IP address has five supporter spots per UTC day across all countries.
The first five distinct browser identities to give a point take those spots.
Each of the five can give one point per country that day, up to 12 points.
Both divisions share each country's point. The limits apply across all languages.

The first accepted point starts season one on its UTC date.
Each season lasts 60 UTC dates. The first request after a deadline archives
the final tables and starts the next season at that deadline, including any
missed seasons. This requires no scheduler.

[The founding roster](../src/config/fanLeagues.ts) seeds the initial tables.
For Brazil and Argentina, it applies the 2026 exchanges between divisions
one and two to the local club registry, including existing season-one previews.
The changes follow [CBF's promotions](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro-serie-b/a/fortaleza-e-vila-nova-garantem-acesso-a-serie-a-de-2027),
[Brazil's relegations](https://ge.globo.com/pe/futebol/brasileirao-serie-b/noticia/2026/12/02/serie-b-de-2027-tem-todos-os-seus-20-clubes-participantes-definidos-veja-lista.ghtml),
[AFA's 2027 top division](https://www.afa.com.ar/es/posts/sorteo-de-la-liga-profesional-2027)
and [Argentina's relegations](https://eleconomista.com.ar/deportes/que-equipos-descendieron-primera-nacional-2027-n98882).
The 24 divisions contain 482 clubs. Portugal, Turkey and Uruguay use
[additional second-tier rosters and local badges](../src/config/fanLeagueTeams.ts)
for Fan Leagues. There are no exchanges with third divisions.

Keep those club IDs stable after launch. Subsequent tables use only
[Fan Leagues results](../src/lib/fanLeagues.ts). Up to four second-division
clubs in Brazil and three in each other country replace the same number of
bottom clubs. A club needs at least one point to earn promotion.
Ties go to the earliest time reaching the current total, then starting order.
An inactive country keeps its divisions.

## Continental cups

Season 1 previews the qualifiers from the current first-division tables.
From Season 2, every season has five knockout cups. The previous season's
final tables determine the full field, including any places tied at zero.

| Cup | Qualifying positions | Clubs | Schedule |
| --- | --- | ---: | --- |
| Champions League | 1–4 in each European league | 32 | 5 rounds of 12 days |
| Europa League | 5–8 in each European league | 32 | 5 rounds of 12 days |
| Conference League | 9–12 in each European league | 32 | 5 rounds of 12 days |
| Libertadores | 1–5 in Brazil and Argentina, 1–3 in Uruguay and Colombia | 16 | 4 rounds of 15 days |
| Sudamericana | 6–10 in Brazil and Argentina, 4–6 in Uruguay and Colombia | 16 | 4 rounds of 15 days |

Each daily point counts toward the domestic table and the club's current
cup tie while the club is still competing. Only cup scores reset between
rounds. A tie advances the higher seed. Seeds follow league position, points,
time of reaching that total and finally the fixed country order. The opening
draw avoids pairing clubs from the same country. Later opponents follow a
fixed bracket. Final results remain available in Past seasons.

## Sharing and search

Share a club at `/{locale}/fan-leagues/club/{clubId}`. Opening an invite
shows the club in its current division and asks for confirmation. Older
`#club-{clubId}` links continue to work. Neither path awards a point on load.

The invite's `/opengraph-image` route supplies the same 1200 × 630 JPEG to
the Post preview, Open Graph and X. Pass `?format=story` for 1080 × 1920.
Both include a QR code pointing to the localized invite on `NEXT_PUBLIC_SITE_URL`
(default `https://footsimu.com`). The cards contain no personal details,
point totals or standings, so the CDN can cache them independently of play.
The display font is a WOFF export of the site's two Barlow Condensed 800
subsets, with the original license in `src/assets/type`.

The localized hub is the canonical search result and contains the game
overview, rules, FAQ and matching structured data in its initial HTML.
It appears in the sitemap, IndexNow core URLs and `llms.txt`. Each club
invite has its own social metadata and returns `noindex, follow`.

## Running locally

With both Upstash settings absent, `npm run dev` stores local results and a
local signing secret in `.next/cache/fan-leagues.json`. This is disposable
development data for a single dev server. Run
`node --test src/lib/fanLeagues.test.ts src/lib/fanLeagueStore.test.ts`
to exercise the rules and API without touching local points or deployed Redis.

## Deployment

Use the existing [poll storage settings and ACLs](POLLS.md). Keep
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` server-side.
No new keys need to be provisioned. Only the UAT preview should receive
preview credentials. A deployed app returns HTTP 503 on a storage failure,
missing credentials or an unrecognized environment.

| `VERCEL_ENV` | Fan Leagues key prefix |
| --- | --- |
| `preview` | `footsimu:uat:{polls}:fan-leagues:` |
| `production` | `footsimu:prod:{polls}:fan-leagues:` |

The API uses a separate prefix inside each existing ACL. One Redis script
checks eligibility, records the point and returns the updated snapshot.
On rollover the server calculates the next divisions, then verifies the old
season number and revision in Redis before committing the changes. The
`season` hash contains current divisions, cup entries, start day, number
and revision. Each `counters` field records a club's season, points, most
recent point time and, from season two, points in each round's date range.
Old-season fields count as zero. The `history` hash keeps all final
tables by season number. The API returns the ten most recent, newest first.

## Identity and limits

The signed `footsimu-fan` cookie is HTTP-only and scoped to
`/api/fan-leagues`. A successful point renews it for 365 days. A hash of
the browser identity keys the last country visited by a successful claim and
each country's last supported club, last UTC day, streak and total points.
An older single-point record carries over to the last club's country only.
The record expires after 365 days without a point.

The server derives a daily keyed hash from the public IP address supplied
by Vercel's `x-vercel-forwarded-for` header. Redis stores up to five daily
browser identifiers under this hash without storing the IP address.
One script checks membership, registers a new supporter if there is room
and records the point atomically. Page loads, rejected attempts and further
points from the same browser on that IP use no additional spots. The daily
identifiers expire and all five spots reopen at 00:00 UTC.

For example, five browsers on the same IP can each give their first point
in a different country. All five can still support a club in each of their
remaining countries. A sixth browser can view the tables but sees a countdown
to midnight UTC in every country, including countries where nobody on that
IP has given a point yet.

On rollout, existing points, streaks and per-country daily limits remain
in effect. The previous counters recorded only totals per country, so they
cannot identify which browsers used an IP. Each browser takes a spot on
its first accepted point from that IP after rollout.

The separate rate limiter uses a keyed hash of the IP address or browser
identity. It permits 30 submission attempts per minute.

Clearing cookies, switching browsers or starting a fresh private session
creates a new identity without releasing the old identity's spot. The system
cannot verify that two browsers belong to the same person. Rotating the Redis
token changes the signing and hashing keys. Club points and archives survive.

## Verification

1. Open `/en/fan-leagues` on UAT. Check that `GET /api/fan-leagues` returns
   a private, uncached snapshot. Reading before the first point leaves
   `season.startDay` null.
2. To test an actual point on UAT, confirm a club and reload in another
   language in the same browser. Both divisions should show that country's
   choice. Confirm a different country's point and switch back to check both.
   These actions count toward the UAT tables.
3. A repeat POST in either division of a used country returns the latest
   snapshot with HTTP 409 and `point_already_given`. A previous UTC day or season returns
   HTTP 409 with `stale`. Neither changes the standings.
4. Check that only the UAT Fan Leagues keys changed. In an isolated test,
   have five distinct browser identities on one IP give points in different
   countries. A sixth identity should get HTTP 429 and `network_limit` in
   every country. Each of the original five should still be able to give a
   point in each country it has yet to support. Recheck at 00:00 UTC.
5. Run `node e2e/fan-leagues.cjs` with `BASE_URL` set to the local server.
   The browser checks intercept API calls to exercise both seasons and a
   simultaneous point submission in another tab without changing the live standings.
