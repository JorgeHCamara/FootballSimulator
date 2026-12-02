# IndexNow

IndexNow tells Bing (and Yandex, Seznam and Naver, which share it) when footsimu.com's pages change, within minutes,
instead of waiting for a crawl. Bing is the site's main search source (Vercel Analytics, Nov 22 – Dec 1 2026: 183
visitors from Bing, 23 from Google). Issue #178.

## How it works

- **The key** is `src/config/indexNow.ts` (`INDEXNOW_KEY`), served as `public/{key}.txt` at
  `https://footsimu.com/{key}.txt`. It isn't a secret: the engines fetch that file to check the site is ours.
- **The workflow** `.github/workflows/indexnow.yml` runs `scripts/indexnow.ts`:
  - after a push to `main` that changes what the sitemap lists (its code, the index policy, the snapshots, the league
    and cup configs), ten minutes later so the deployment is live;
  - every day at 08:17 UTC, after the odds snapshots (06:41 UTC), which commit to `main` without starting it;
  - by hand (Actions, IndexNow, Run workflow), with a dry run option.
- **The script** reads the live sitemap (`/sitemap.xml` and every piece), compares it with the last run's list (kept
  in the Actions cache, never committed) and sends the new, changed (another `<lastmod>`) and removed addresses to
  `https://api.indexnow.org/indexnow`, 10,000 at most a request. The first run sends the whole sitemap once.
- **Nothing runs on the site**: no route, no middleware, no revalidation, no runtime cost.
- **Failures** are logged (`HTTP 4xx/5xx`) and never fail a job. The list is only saved when everything was sent,
  so the next run sends the same addresses again.

## Dry run

Print what would be sent, without sending (and without saving the list):

```bash
INDEXNOW_DRY_RUN=1 node scripts/indexnow.ts
```

`INDEXNOW_BASE=http://localhost:3000` reads a local build's sitemap instead; `INDEXNOW_STATE=path.json` uses another
last-run list.

## Rotate the key

1. Make a new key (8–128 letters, digits or `-`), e.g. `openssl rand -hex 16`.
2. Set `INDEXNOW_KEY` in `src/config/indexNow.ts`, rename `public/{old}.txt` to `public/{new}.txt` with the new key as
   its only content, and deploy.
3. Check `https://footsimu.com/{new}.txt` answers with the key. The next run uses it.

## Turn it off

Disable the workflow (Actions, IndexNow, the "…" menu, Disable workflow), or delete
`.github/workflows/indexnow.yml`. The key file can stay: on its own it does nothing.
