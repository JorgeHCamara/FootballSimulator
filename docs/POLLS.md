# Fan Polls and Head-to-Head

Votes are shared across languages. The IDs in [`pollList.ts`](../src/config/pollList.ts)
and [`battles.ts`](../src/config/battles.ts) identify polls in links and Redis.
Keep the IDs and their options stable after launch. Give a new season its own IDs.

## Storage

For a local preview, run `npm run dev` with both Redis settings empty. Votes
are in memory in that development process and can disappear on restart or hot reload.

Use one Upstash Redis database with eviction disabled and a separate ACL user
for each deployment environment. They share capacity and availability. No schema
setup or seed data is required.

| Vercel scope | `VERCEL_ENV` | ACL user | Prefix for votes, counts and rate limits |
| --- | --- | --- | --- |
| Production | `production` | `footsimu_prod` | `footsimu:prod:{polls}:` |
| Preview, branch `uat` | `preview` | `footsimu_uat` | `footsimu:uat:{polls}:` |

The API selects the prefix at request time. Every Preview uses the UAT prefix,
so give credentials only to the `uat` branch. With Redis configured, an unknown
or missing `VERCEL_ENV` fails before making a Redis request. Missing or invalid
credentials and storage outages return HTTP 503 on deployed sites. The API
never falls back to temporary votes on a failed request. The old unscoped
`footsimu:{polls}:` keys are neither read nor moved.

### Create the two access tokens

1. In the [Upstash console](https://console.upstash.com/), open the Redis database.
   Copy the HTTPS `UPSTASH_REDIS_REST_URL` from **Connect → REST**. Keep the
   administrative Standard token out of the application.
2. Open the database's browser CLI and run `ACL USERS`. Use two fresh usernames.
   If a name already exists, choose a new name for both commands for that user.
   Rules on existing users accumulate.
3. Run each command below separately in the Upstash CLI. Replace the matching
   uppercase placeholder with the generated token. Keep the leading `>` directly
   before the token in `SETUSER` only. Save each raw token in a password manager.
   Keep the CLI output and history private.

```text
ACL GENTOKEN footsimu_uat
ACL SETUSER footsimu_uat on >UAT_TOKEN ~footsimu:uat:{polls}:* +eval +incr +expire +hget +hincrby +hset +hlen +hgetall
```

```text
ACL GENTOKEN footsimu_prod
ACL SETUSER footsimu_prod on >PROD_TOKEN ~footsimu:prod:{polls}:* +eval +incr +expire +hget +hincrby +hset +hlen +hgetall
```

4. Check that each `SETUSER` returned `OK`. Run `ACL GETUSER footsimu_uat` and
   `ACL GETUSER footsimu_prod`. Each user should be enabled, restricted to its own
   key pattern and granted only the commands above. Include the literal braces.
   [ACL GENTOKEN](https://upstash.com/docs/redis/commands/server/acl-gentoken)
   generates a REST token. [ACL SETUSER](https://upstash.com/docs/redis/commands/server/acl-setuser)
   assigns its permissions.

### Configure Vercel and verify

1. In the project's **Settings → Environment Variables**, enable access to
   [system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables).
   Vercel supplies `VERCEL_ENV` automatically.
2. Set `UPSTASH_REDIS_REST_URL` (Config) to the same HTTPS endpoint in Production
   and Preview for the branch `uat`. Set `UPSTASH_REDIS_REST_TOKEN` (Secret)
   separately in each scope to its user's raw token. Edit any existing entries.
   Leave Development and other preview branches unselected. Keep these variables
   server-only. No Redis secrets are needed in GitHub Actions.
3. Deploy the code to `uat` using [Deploy uat](DEPLOY.md#uat-on-github-actions).
   The build script removes runtime-only Redis settings from the pulled file.
   The [prebuilt deployment](https://vercel.com/docs/cli/deploy#associate-a-cli-deployment-with-a-git-branch)
   includes branch metadata so Vercel can supply the UAT token at runtime.
4. Sign in to the UAT preview and visit `/en/polls`. Vote once, reload and
   change the vote. Check in the Upstash Data Browser that the vote and counts
   appear under `footsimu:uat:{polls}:` only. The total should increase once.
5. Deploy the same code to `main`. Check `/api/polls?totals=1` on production
   and UAT. Each should return HTTP 200. UAT votes should leave production totals
   unchanged. Public totals can take 30 seconds to refresh. After any change to a
   [Vercel variable](https://vercel.com/docs/environment-variables), redeploy the affected environment.

## Voting

The homepage requests `GET /api/polls?totals=1` for public vote totals only.
The CDN can cache those totals for 30 seconds. The polls page requests
`GET /api/polls` for the current browser's choices, which reveals option counts
only for polls that browser has voted in. This response and submissions are private
and uncached.

The first visit to the polls page sets a random, HTTP-only session cookie
scoped to `/api/polls`. After a vote the browser keeps it for a year from the
latest submission. The page sends `POST /api/polls` with the cookie and JSON
containing a string `pollId` and numeric `clubId`. A browser can change its vote.
Clearing cookies or using another browser permits a fresh vote.

Each question has its own `pollId`, even within a league and season. Best Fans
ballots use a club registry ID for `clubId`. The binary Manchester United
ballot (`manchester-united-2026-27-relegation`) uses `1` for Yes (relegated)
and `2` for No (stays up) across all languages.

Each poll uses two Redis hashes under its environment prefix. The votes hash maps
a poll-specific digest of the random cookie to a choice ID. Its size is the total.
The counts hash holds each choice's tally. A single [Lua script](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval)
updates both together, including changes and retries. A separate one-minute key
limits submissions to 30 per minute across the polls. The key uses a keyed digest
of the [Vercel client IP](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)
when available, otherwise the browser identifier. The app sends neither the raw
IP nor the cookie to Redis.

## Weekly head-to-head records

Fan Polls lives at `/{locale}/polls` and lists the league ballots.
Head-to-Head lives at `/{locale}/head-to-head`. Links ending in `#players`
or `#clubs` open the current Battle of the Week for that section. A link
ending in a battle ID always opens that matchup. Old links to a matchup
on the polls page forward to the new page.

Players and Clubs rotate independently on one server clock. Home reads
`/api/polls?battles=1&clock=1` without a cookie. The voting page gets the
same `week` and `deadline` (UTC milliseconds) alongside the results. Its
countdown updates locally each second.

The first Head-to-Head request after the legends release stores a single
activation timestamp in the environment's `battles:clock` hash under
`legends`. An atomic read and conditional write preserve the timestamp
across server starts and deployments. The open week keeps its original ID,
opening time, voter keys, and counters. Its new deadline is seven days from
activation. Subsequent rounds start at that deadline and run for seven
days each. The development server keeps its clock in memory with its votes.

Club and player ballots use `/api/polls?battles=1`. The browser submits the
current `week`, `pollId` and numeric `clubId`. That last field identifies one
of the two options in the selected matchup, including when both are players.
The API validates the choice against that matchup before recording it.

With Redis configured, the head-to-head API writes to one permanent hash per
environment, `footsimu:uat:{polls}:battles:history` or
`footsimu:prod:{polls}:battles:history`. The existing ACLs cover these keys.
The `latest` field is the highest week opened. Each numeric field is the
versioned JSON record for that week, starting with week 0 on 28 December 2026.

On the first request in a round, the voting script requests the localized
manifest from the server and seeds every matchup from the existing weekly
counters. This includes votes cast earlier in the launch week. The script
checks the week again on initialization, so concurrent requests cannot
reset a score. The same Redis script updates the record with each accepted
vote or change. It stores no browser identifiers or individual voting log.

Each record includes the UTC opening and closing times, matchup IDs, country,
featured status, original names and questions in all three languages, both
choices and their votes, total, margin and outcome. A win has a `winnerId`.
A positive tie is a `draw`, and an empty ballot is `no_votes`.

Club entries retain their `clubs` array. Player entries have `kind: "players"`,
a `players` array and a `nation` category. For example, `ronaldinho-vs-ronaldo`
uses `country: "br"` and `nation: "Brazil"`. The translated category comes from
`Countries` in the messages. Passing `gb-eng` to `playerBattle` assigns England.
Each new player matchup needs a question and a phrase to emphasize in each
language, plus `public/battles/<art>.webp` and `public/battles/<art>-mobile.webp`.
All translations share the same matchup ID and counters.

Append new matchups to [the battle list](../src/config/battles.ts) without
reordering existing entries or changing their IDs or options midweek. On
first access the script extends an open record with only the new ballots.
It keeps the original featured matchup for each existing section, wording
and scores. New weekly records mark one matchup per section as featured.
Closed weeks remain untouched.

The current record is provisional until its exclusive `closesAt` in UTC.
The server only admits votes for its current week. Redis
rejects older requests after a newer round opens. No scheduled task or
visitor at the cutoff is required. A whole week with no requests has no
record. The original hashes remain intact. Keep eviction disabled.
The in-memory development fallback is temporary and has no persistent archive.

Run `node --test src/lib/pollStore.test.ts src/config/polls.test.ts src/config/battles.test.ts` for offline checks.
