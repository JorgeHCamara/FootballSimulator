# Fan Leagues

Each public IP address has five supporter spots per UTC day across all countries.
The first five distinct browser identities to give a point take those spots.
Each of the five can give one point per country that day, up to 12 points.
All divisions share each country's point. The limits apply across all languages.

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
The 26 divisions contain 521 first teams. Reserve sides and their points
are excluded from new and saved tables before calculating promotion and
relegation places. Portugal, Turkey and Uruguay use
[additional second-tier rosters and local badges](../src/config/fanLeagueTeams.ts)
for Fan Leagues. England adds 24 League One clubs and Brazil adds the
[24 clubs in Série C for 2027](https://ge.globo.com/mg/triangulo-mineiro/futebol/brasileirao-serie-c/noticia/2026/11/15/serie-c-2027-define-todos-os-24-participantes-veja-lista.ghtml).
The Brazilian tables include the exchanges between Série B and Série C,
the six clubs promoted from Série D and the two relegated to Série D.
Existing saves gain the new divisions without losing supporter points.

Keep those club IDs stable after launch. Subsequent tables use only
[Fan Leagues results](../src/lib/fanLeagues.ts). At each division boundary, up to four clubs in
Brazil and three elsewhere replace the same number of bottom clubs from
the division above. Division 2 can send clubs both up and down in England
and Brazil. Each club moves at most one division per season. A club needs at least one point to earn promotion.
Ties go to the earliest time reaching the current total, then starting order.
An inactive country keeps its divisions.

## Weekly standings and Club of the Week

All 26 divisions start a new week at 00:00 UTC every Monday. Each public
IP address can contribute **one weekly point per club per UTC day**. If
five supporters on one IP back the same club today, the club gets one
weekly point, five season points and five points in any active cup tie.
All five supporters keep their personal credit and streaks.

A club needs at least one weekly point to compete for rewards. **Only
first place earns Club of the Week** and can share a celebration from the
weekly standings or the club dialog throughout the next week.

Rank clubs by **weekly points divided by the club’s own target**. Set
targets on Monday and keep them fixed until the next week.

1. Find each club’s median weekly score over the last four completed weeks.
   Use only the available weeks at launch and include zero scores after
   tracking starts. For an even count, average the middle two scores.
2. Take the median of these club medians in Monday’s division, including
   only clubs that scored at least once during that period. The division
   minimum is 25% of that figure, rounded up, with a floor of 6. A division
   with no history starts at 6. A median of 81 raises the minimum to 21.
3. Give each club the higher of its own median and the division minimum.
   The club’s own median can include half a point.

For example, 10 points against a target of 6 is 166.7%, ahead of 63 points
against a target of 50 (126%). Compare the full ratios without capping
or rounding. Ties go to the club that reached that percentage first,
then Monday’s division order. A club keeps its own scoring history across
seasons and division changes. Only weekly points count toward targets.

Start the prize calculation with the median of **all positive weekly
totals** in the division this week. Raise it to 5 if lower, then cap
the base at the winner’s weekly score. For example, a median of 32 and
a winner with 10 weekly points give a base of 10.

Only first place gets a performance multiplier. Below 100% of target it is
1×. At 100%, 150% and 200% it rises to 1.25×, 1.5× and 2× respectively.
Compare the exact ratio. Multiply the unrounded base, then round once
and cap the award at the winner's own weekly points. For example, 7 points
against a target of 6 with a base of 5 earns +6. At 9 points that becomes
+8 if the base stays the same. Places 2 to 5 use the original base.

Apply each share before rounding to the nearest whole season point, with
half points rounded up. Every active Top 5 finisher earns at least one
point. Each award is capped at the club’s own weekly score and the award
for the place above. If the runner-up earns only two weekly points, for
example, second through fifth place can each earn at most two bonus points.

| Weekly finish | Share of base | Example below 100% with a base of 10 and no further caps |
| --- | ---: | ---: |
| 1st | 100% | +10 |
| 2nd | 70% | +7 |
| 3rd | 50% | +5 |
| 4th | 30% | +3 |
| 5th | 20% | +2 |

Meeting the exact weekly target guarantees at least one season point.
Clubs finishing sixth or lower earn one point if they hit their target.
Clubs in the Top 5 receive only their placement prize. The target reward
never stacks with it. Both settle at the weekly cutoff and neither counts
toward cup scores or future targets. A target of 8.5 takes 9 points to reach.

Projected bonuses change with the standings and division median until the
week closes. Weekly rallies show the current position and progress toward
the target. The scarf and headline use club colours. The gold badge shows
the prize for the goal in the headline. The leader chases the next milestone until 200%, then defends first. Places
two through five chase first. Other clubs chase their target if they need
fewer points to reach it than to take fifth. Once the target is reached,
or if both goals are equally close, they chase the Top 5.
Calculate the bonus by adding the points needed, holding rivals steady,
then recalculating the order, median and caps. Each gap is the
smallest number of points that strictly beats the rival’s current ratio.
A club with no points earns no prize, even in a quiet division.

The weekly table keeps the divisions in effect on Monday. If a 60-day season
ends midweek, the table combines that week's points from both seasons. A
promoted club changes weekly divisions the following Monday. The prize goes
to the season containing Sunday. If the season ends on Sunday, its final
table includes the bonus before determining the champion, promotions,
relegations and continental qualification. No prizes go into the following
week, cup ties, fan share percentages, personal totals or streaks.

Live season counters contain only points from supporters. The server
derives bonuses once per completed week from the original weekly scores
and includes them in `season.points`. The `season.bonusPoints` field
identifies the part of each total awarded as prizes. Award timestamps
use Monday at 00:00 UTC for tie-breaking, regardless of when the next
request arrives. Final archived tables retain the awarded totals.
[The weekly rules](../src/lib/fanWeeks.ts) define the target minimum
with `MIN_WEEKLY_TARGET` and `TARGET_FLOOR_PERCENT`, and the prize
percentages and initial base floor with `WEEKLY_SHARES` and `MIN_WEEKLY_BONUS`.

Weekly scoring starts with the first accepted point after rollout. The
`weeklyStart` field preserves that Monday across seasons. Earlier season
totals have no daily breakdown, so the first week can be partial. No
scheduler or backfill is required.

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

## Live from Fan Leagues

The home page shares five public highlights across languages on its existing
hourly refresh. Each item opens the club's rally, with `?rally=week` for
weekly standings. The home page never polls the private game API.

Each accepted point records its club, season, revision, time and previous
tie-break times in a Redis hash named `points:<UTC hour since epoch>`.
The field `point:<season>:<revision>` keeps simultaneous claims distinct.
The hash expires 24 hours after the hour ends. The home snapshot reads
the 25 overlapping hours in the same Redis script and excludes points
at or before the exact 24-hour cutoff. There is no point-count limit.
The log contains no supporter or network identifiers. Game polls and
share cards skip it. The home page still refreshes hourly.

For the first day of writes, the reader also accepts verified points
from the old rotating fields. Already overwritten points cannot be
recovered. A season rollover keeps the tail of the previous season for
streaks, but ranking changes only use the current season and week.

At each hourly refresh, up to two clubs with at least two supporter points
in the past hour get flame cards, ranked by gain and then latest point.
If none qualify, the strip tries six hours, then 24. The preceding point
must be outside the window so a truncated trail never produces a partial
total. Monday prizes are excluded. The same club appears only once.

The strip compares rankings before and after confirmed points in the
current week and season, stopping at the first gap in the records. It also
recognizes the exact point that reached a weekly target from the weekly
total and its tie-break time. Relative times disappear after six hours.
Current races, standings and invitations never borrow a point's timestamp.
When no scores are available, the strip links directly to real clubs
without claiming a rank, match or fan action.

Run `node --test src/lib/homeFanMoments.test.ts` for ranking and selection
cases and `node e2e/home-fan-moments.cjs` against a local sample build for
the three languages and mobile and desktop layouts.

## Sharing and search

Share a club at `/{locale}/fan-leagues/club/{clubId}`. Opening an invite
shows the club in its current division and asks for confirmation. Older
`#club-{clubId}` links continue to work. Neither path awards a point on load.

The invite's `/opengraph-image` route supplies the same 1200 × 630 JPEG to
the Post preview, Open Graph and X. Pass `?format=story` for 1080 × 1920.
Both include a QR code pointing to the localized invite on `NEXT_PUBLIC_SITE_URL`
(default `https://footsimu.com`). The plain invitation stays cacheable.
Shares from the game use `?rally=auto`, `?rally=week` or `?rally=cup` to
show the weekly race or a season or cup opponent and deadline. The optional
`v` parameter refreshes chat previews by minute. A celebration uses
`?winner=<Monday UTC epoch day>`. The server checks the winner against
completed weekly scores before publishing the image. The dynamic cards
are served with `Cache-Control: no-store`. They include no personal data
and work without a supporter cookie. Rally and celebration captions
in English, Portuguese and Spanish use no emojis or em dashes.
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
`node --test "src/lib/fan*.test.ts" "src/app/*/fan-leagues/*.test.ts"`
to exercise the rules and API without touching local points or deployed Redis.

## Deployment

Use the existing [poll storage settings and ACLs](POLLS.md). Keep
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` server-side.
No new credentials are needed. Only the UAT preview should receive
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

Weekly totals and the time each club reached them use fields named
`week:<slot>:<club>` in the same season hash. Each field includes a season
number so old values are ignored. Slot zero covers the Monday of the
season's first week. The history hash stores the archived weekly breakdown
under `weeks:<season>`. The first targets of a season use scores from
the previous season, even if the new season starts on Monday. Regular
responses include the live week and five preceding weeks so the last
winner can be checked against its four-week target. Older celebration
links require the winning week and its target history in the archive.

## Identity and limits

The signed `footsimu-fan` cookie is HTTP-only and scoped to
`/api/fan-leagues`. A successful point renews it for 365 days. A hash of
the browser identity keys the last country visited by a successful claim and
each country's last supported club, last UTC day, streak and total points.
An older single-point record carries over to the last club's country only.
The record expires after 365 days without a point.

The server derives a daily keyed hash from the public IP address supplied
by Vercel's `x-vercel-forwarded-for` header. Redis uses two hashes under
the Fan Leagues prefix. Both expire at 00:00 UTC and neither stores the IP.

- `supporters:<daily hash>` holds up to five daily browser identifiers.
  Page loads, rejected attempts and further points from the same browser
  on that IP use no additional spots.
- `weekly-clubs:<daily hash>` records the club IDs that have received
  today’s weekly point from this IP. Only the first accepted point for
  each club updates its weekly score and tie-break time.

One script checks both hashes, admits eligible supporters and records
their points atomically. If another supporter on that IP already backed
the same club, the successful POST includes `support[country].weeklyCounted`
set to `false`. The club dialog explains the season credit and weekly
limit. GET responses retain the flag for that browser and country until
midnight UTC. The flag is omitted in all other cases.

For example, five browsers on the same IP can each give their first point
in a different country. All five can still support a club in each of their
remaining countries. A sixth browser can view the tables but sees a countdown
to midnight UTC in every country, including countries where nobody on that
IP has given a point yet.

Existing weekly scores stay intact when the per-club IP limit rolls out.
Earlier counters did not associate clubs with IPs, so the daily club
record starts with the first accepted point from each IP after rollout.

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
   language in the same browser. All divisions should show that country's
   choice. Confirm a different country's point and switch back to check both.
   These actions count toward the UAT tables.
3. A repeat POST in any division of a used country returns the latest
   snapshot with HTTP 409 and `point_already_given`. A previous UTC day or season returns
   HTTP 409 with `stale`. Neither changes the standings.
4. Check that only the UAT Fan Leagues keys changed. In an isolated test,
   have five distinct browser identities on one IP give points in different
   countries. A sixth identity should get HTTP 429 and `network_limit` in
   every country. Each of the original five should still be able to give a
   point in each country it has yet to support. Recheck at 00:00 UTC.
5. In an isolated test, have two browsers on one IP support the same club.
   Verify two season points, two points in any active cup tie and one
   weekly point. Reload the second browser to check the shared-network
   notice. A different IP can still give that club a weekly point today.
6. Run `node e2e/fan-leagues.cjs` with `BASE_URL` set to the local server.
   The browser checks intercept API calls to exercise both seasons and a
   simultaneous point submission in another tab without changing the live standings.
   They also cover a weekly race across a season boundary, the award for
   the last completed week and the localized club share links.
