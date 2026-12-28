# IndexNow

IndexNow tells Bing (and Copilot, ChatGPT Search, Yandex, Seznam and Naver, which share it) when footsimu.com's pages
change, within minutes, instead of waiting for a crawl. Bing is the site's main search source (Vercel Analytics,
Nov 22 – Dec 1 2026: 183 visitors from Bing, 23 from Google). Issue #178.

## How it works

- **The key** is `src/config/indexNow.ts` (`INDEXNOW_KEY`, a 32-character lowercase hex string), served as
  `public/{key}.txt` at `https://footsimu.com/{key}.txt`. It isn't a secret: the engines fetch that file to check the
  site is ours. `INDEXNOW_KEY` in the environment overrides it when it is another 32-character lowercase hex string;
  deploy the matching `public/{key}.txt` with it.
- **The refresh ping** (`scripts/indexnow-ping.ts`, `src/lib/indexNow.ts`) runs on GitHub Actions after production
  odds and results updates:
  - `.github/workflows/revalidate-leagues.yml`, when a league, cup or continental competition changed;
  - `.github/workflows/odds-snapshots.yml`, when new snapshots or xG were published;
  - `scripts/seasons/publish.ts`, when a stored season publication was confirmed.
  It sends **one** batched `POST https://api.indexnow.org/indexnow` with `{ host, key, keyLocation, urlList }` and a
  5 second timeout. It fires only for `https://footsimu.com` (never uat, preview deployments or local). The URL list
  includes Home, Career and Fan Leagues in English, Portuguese and Spanish, plus each updated competition's own page.
  Club invitations, team pages, match pages, chance pages, odds reports and non-canonical addresses are left out.
- **The sitemap workflow** `.github/workflows/indexnow.yml` runs `scripts/indexnow.ts`:
  - after a push to `main` that changes what the sitemap lists (its code, the index policy, the snapshots, the league
    and cup configs), ten minutes later so the deployment is live;
  - every day at 08:17 UTC, after the odds snapshots (06:41 UTC), which commit to `main` without starting it;
  - by hand (Actions, IndexNow, Run workflow), with a dry run option.
  It reads the live sitemap, compares it with the last run's list (kept in the Actions cache, never committed) and
  submits the same allow-list of core and competition pages.
- **Nothing runs on the site**: no route, no middleware, no revalidation, no new Vercel function, no runtime cost.
- **Failures** are logged (`HTTP 4xx/5xx`, timeout) and never fail a refresh, snapshot or publication job.

## Dry run

Print what the sitemap job would send, without sending (and without saving the list):

```bash
INDEXNOW_DRY_RUN=1 node scripts/indexnow.ts
```

`INDEXNOW_BASE=http://localhost:3000` reads a local build's sitemap instead; `INDEXNOW_STATE=path.json` uses another
last-run list. A ping against any host other than `https://footsimu.com` is skipped.

```bash
INDEXNOW_SITE=https://footsimu.com node scripts/indexnow-ping.ts PL BSA
```

## Rotate the key

1. Make a new key (`openssl rand -hex 16`).
2. Set `INDEXNOW_KEY` in `src/config/indexNow.ts`, rename `public/{old}.txt` to `public/{new}.txt` with the new key as
   its only content, and deploy.
3. Check `https://footsimu.com/{new}.txt` answers with the key. The next run uses it.

## Turn it off

Disable the workflow (Actions, IndexNow, the "…" menu, Disable workflow), or delete
`.github/workflows/indexnow.yml`. The key file can stay: on its own it does nothing.
