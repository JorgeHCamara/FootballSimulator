# Fan polls

The three 2026/27 ballots share votes across languages. The IDs in
[`pollList.ts`](../src/config/pollList.ts) identify polls in links and Redis.
Keep the IDs and their club rosters stable after launch. Give a new season its own IDs.

## Storage

For a local preview, run `npm run dev` with both Redis settings empty. Votes
are in memory in that development process and can disappear on restart or hot reload.

For shared voting, configure these server environment variables from the same
[Upstash Redis database](https://upstash.com/docs/redis/features/restapi), then
restart or redeploy the app.

- `UPSTASH_REDIS_REST_URL` is the HTTPS REST endpoint.
- `UPSTASH_REDIS_REST_TOKEN` is the read/write token. Keep it out of client code and Git.

Use a separate test database for previews. No schema setup or seed data is required.
Use persistent storage with eviction disabled so Redis retains votes and counters
together. Production (`next start` and Vercel) requires both settings. Missing or
invalid credentials and Redis outages return HTTP 503. The app never silently
switches to temporary storage during an outage.

## Voting

The homepage requests `GET /api/polls?totals=1` for public vote totals only.
The CDN can cache those totals for 30 seconds. The polls page requests
`GET /api/polls` for the current browser's choices, which reveals club counts
only for polls that browser has voted in. This response and submissions are private
and uncached.

The first visit to the polls page sets a random, HTTP-only session cookie
scoped to `/api/polls`. After a vote the browser keeps it for a year from the
latest submission. The page sends `POST /api/polls` with the cookie and JSON
containing a string `pollId` and numeric `clubId`. A browser can change its vote.
Clearing cookies or using another browser permits a fresh vote.

Each poll uses two Redis hashes under `footsimu:{polls}:`. The votes hash maps
a poll-specific digest of the random cookie to a club ID. Its size is the total.
The counts hash holds each club's tally. A single [Lua script](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval)
updates both together, including changes and retries. A separate one-minute key
limits submissions to 30 per minute across the polls. The key uses a keyed digest
of the [Vercel client IP](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)
when available, otherwise the browser identifier. The app sends neither the raw
IP nor the cookie to Redis.

Run `node --test src/lib/pollStore.test.ts src/config/polls.test.ts` for offline
checks. To verify a test deployment, vote in one browser, refresh and change the
choice. The total should increase once. Another browser should see that total
without the choice or breakdown until it votes.
