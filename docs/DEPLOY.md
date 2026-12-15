# Deploying Foot Simu to footsimu.com

Foot Simu is hosted on [Vercel](https://vercel.com), the platform built by the Next.js team. It supports everything the app uses with no extra configuration:
- pre-rendered pages that refresh when their league's results change
- generated share images
- language redirects

HTTPS, a global CDN and a preview link for every pull request are included.

**Plans:** the free Hobby plan is for non-commercial use. Switch to Pro (about $20/month) once the site shows ads or earns money.

## 1. Prepare the GitHub repository

Production deploys from the `main` branch. In GitHub → **Settings → General → Default branch**, choose `main`.

## 2. Buy the domain

Buy `footsimu.com` at [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/) (sold at cost) or directly in Vercel (**Domains → Buy**).

## 3. Create the Vercel project

1. Sign up at vercel.com with your GitHub account.
2. **Add New → Project** → import `JorgeHCamara/FootballSimulator`.
3. Framework: **Next.js** (detected automatically). Leave the build settings at their defaults.
4. In **Settings → Build and Deployment**, set Node.js to **22.x**, and make sure the production branch is `main`.

## 4. Environment variables

In **Settings → Environment Variables**, add these for *Production* and *Preview*:

| Name | Value |
|---|---|
| `FOOTBALL_DATA_API_KEY` | Your free key from https://www.football-data.org/client/register. Optional: the fallback source when ESPN's public feed (the main source) fails. |
| `NEXT_PUBLIC_SITE_URL` | `https://footsimu.com` |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Added in step 7 |
| `REVALIDATE_TOKEN` | Optional: a long random string (e.g. `openssl rand -hex 32`). With it, and the same value as the GitHub repository secret `REVALIDATE_TOKEN`, a scheduled job refreshes a league's page and all its club pages together when new results come in (see "Shared outlook" in the README). Production only. |
| `FOOTSIMU_DATA_URL` | Optional, and normally left unset. Where the running site reads the daily job's odds snapshots and xG from, so their commit needs no deployment (see "Published data" in the README). Unset on Vercel: main's files on GitHub (`https://raw.githubusercontent.com/JorgeHCamara/FootballSimulator/main`), which works while the repository is public. `off` reads only the files the deployment was built with (then a data commit must be deployed by hand). |
| `FOOTSIMU_DATA_TOKEN` | Only if the repository is made private: a GitHub token with read access to its contents, sent when reading those files. |

Ad slots (see "Ad slots" in the README) stay off unless these are set, after the AdSense review and alongside `NEXT_PUBLIC_ADSENSE_CLIENT`:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_ADS_SLOTS` | `1` turns the reserved ad slots on (off when unset). |
| `NEXT_PUBLIC_ADS_UNIT_IN_CONTENT` | The AdSense ad unit id (digits) for the slots in the pages. |
| `NEXT_PUBLIC_ADS_UNIT_RAIL` | The ad unit id for a desktop rail (none is placed yet). |
| `NEXT_PUBLIC_ADS_DEBUG` | `1` shows each slot's box labelled "Ad", to check the layout on a preview. |

Redeploy after changing variables: **Deployments → … → Redeploy**.

## 5. Connect footsimu.com

1. **Settings → Domains** → add `footsimu.com`, then add `www.footsimu.com` and set it to **redirect to footsimu.com** (308).
2. At your registrar, create the DNS records Vercel shows. Usually:

   | Type | Name | Value |
   |---|---|---|
   | A | `@` | `76.76.21.21` |
   | CNAME | `www` | `cname.vercel-dns.com` |

   On Cloudflare, set these records to **DNS only** (grey cloud) so Vercel can issue the certificate.
3. Wait for Vercel to show the domain as **Valid**. HTTPS is set up automatically, usually within minutes.

## 6. Check the live site

- **footsimu.com must be the primary domain.** `https://footsimu.com/pt` should load directly, and `https://www.footsimu.com/pt` should redirect (308) to it. If it's the other way round, Google sees every page's canonical address pointing at a redirect and may not index the site. Fix it under **Settings → Domains**: `footsimu.com` with no redirect, `www.footsimu.com` redirecting to `footsimu.com`. Check with `curl -I https://footsimu.com/pt` (expect `200`) and `curl -I https://www.footsimu.com/pt` (expect `308`).
- `https://footsimu.com` redirects to your language (for example `/pt` on a Portuguese browser).
- League pages show real teams.
- `https://footsimu.com/sitemap.xml` (an index of the sitemap's pieces) and `/robots.txt` list footsimu.com URLs; `npm run sitemap:check` passes.
- Pasting a league link into WhatsApp or X shows the preview image.

## 7. Google Search Console

footsimu.com is verified as a **URL prefix** property (`https://footsimu.com`) with the **HTML tag** method, and its sitemap is submitted.

- The verification code is in `src/lib/site.ts` (`GOOGLE_SITE_VERIFICATION`) and is added to every page. **Don't remove it**: Google re-checks the tag and the property would lose its verification.
- `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` is only needed to override it, for example when deploying to another domain.

To set it up again from scratch:

1. Go to https://search.google.com/search-console → **Add property** → **URL prefix** → `https://footsimu.com`.
2. Choose the **HTML tag** method and put the `content="…"` value in `GOOGLE_SITE_VERIFICATION` (or the env var), then deploy.
3. Click **Verify**, then open **Sitemaps** and submit `https://footsimu.com/sitemap.xml`.
4. Speed up the first crawl: **URL Inspection** → paste `https://footsimu.com/pt` → **Request indexing**. Repeat for `/en`, `/pt/brasileirao` and `/en/premier-league`.
5. Expect brand searches ("foot simu") to show the site within days of indexing, league searches ("simulador série b") within weeks, and broad terms ("football simulator") only over time and with links from other sites. Search Console's **Pages** and **Performance** reports show the progress.
6. Optional: do the same in [Bing Webmaster Tools](https://www.bing.com/webmasters), which can import directly from Search Console.

## Day to day

- Make changes on a branch and open a pull request. Vercel posts a preview link on it.
- Merging into `uat` deploys the preview (`football-simulator-bay.vercel.app`, behind Vercel Authentication), built on GitHub Actions: see "uat on GitHub Actions" below.
- Merging into `main` deploys to footsimu.com.
- If a deploy breaks something, use **Deployments → … → Promote to Production** on the previous deploy to roll back instantly.

## Limits to keep in mind

- **Data API usage:** data is cached for an hour, so the site makes about a dozen football-data.org requests per hour. That is far below the free tier's 10 requests per minute.
- **Commercial use:** football-data.org's free tier is for non-commercial use. If Foot Simu starts making money, check their paid plans.

## Data commits don't deploy

The daily "Odds snapshots" job commits new snapshots and xG to `main`. `vercel.json` (`ignoreCommand`, `scripts/vercel-ignore.mjs`) skips the build of a commit to `main` that changes nothing but `src/data/snapshots` and `src/data/xg` since the last successful deployment; the deployment shows as **Canceled** ("Ignored Build Step") in the dashboard, which is expected. The running site reads the new files from the repository and the job tells it which ones are new (see "Published data" in the README). Every other commit to `main` and every manual **Redeploy** builds as before; `uat` is built on GitHub Actions instead (below) and other branches aren't built. No branch but `main` even gets a Git deployment: `vercel.json`'s `git.deploymentEnabled` turns them off (see "Branches that deploy" below), so no **Canceled** entry is created for them. `vercel.json` takes the place of a dashboard "Ignored Build Step" setting, so leave that field on its default.

## Branches that deploy

`vercel.json` has `"git": { "deploymentEnabled": { "main": true, "uat": false, "*": false, "**": false } }` (issues #239, #283 and #334). Vercel creates a Git deployment for `main` only. Before #334 only `claude/*` and `uat` were turned off, so every push to `feat/*`, `fix/*`, `preview/*`, `bot/*` and other branches created a deployment that `ignoreCommand` then cancelled (**Canceled**, "Ignored Build Step"); each one still starts a build machine and is billed as Build CPU Minutes.

Vercel matches the keys as minimatch globs, an unmatched branch deploys, and a branch that matches several rules deploys if at least one of them is `true` ([Vercel's docs](https://vercel.com/docs/project-configuration/git-configuration), "Branches matching multiple rules"). A glob's `*` doesn't cross a `/`, so `"*"` covers one-segment names (`hotfix`) and `"**"` covers names with a `/` (`feat/x`, `fix/a/b`). `main` matches `"main": true` (and `"**"`), so it deploys; every other branch matches only `false` rules. `uat` stays named for readability. `deploymentEnabled` governs only the deployments Vercel starts from Git, not a `vercel deploy --prebuilt` from the CLI, so the **Deploy uat** workflow is unaffected. A branch follows the new rule only once its commits contain this `vercel.json`.

| Branch | Vercel deployment |
| --- | --- |
| `main` | Built by Vercel from Git (a commit of only snapshots and xG is still skipped by `ignoreCommand`) |
| `uat` | Built on GitHub Actions and deployed prebuilt to `football-simulator-bay.vercel.app` (next section). No Git deployment |
| any other branch | None. GitHub Actions CI (`.github/workflows/ci.yml`) still type-checks, tests and builds the pull request |

Never remove `"main": true` while `"*"` or `"**"` is `false`, and never set the whole property to `false`: `main` is the production build. `scripts/vercelIgnore.test.ts` checks that `main` deploys and that sample branch names don't. To roll back, remove the `"*"` and `"**"` lines: every branch but `uat` gets a Git deployment again, and `ignoreCommand` cancels all but `main`'s. After changing it, check that **Deploy uat** still produces a deployment and `football-simulator-bay.vercel.app` serves the new `uat` commit.

## uat on GitHub Actions

`uat` isn't built on Vercel's machines (issue #200): `.github/workflows/deploy-uat.yml` builds it on GitHub Actions on every push to `uat` (or by hand, **Actions → Deploy uat → Run workflow** on `uat`) and uploads the result as a prebuilt deployment, so the preview costs no Vercel build minutes. `main` is still built by Vercel from Git, exactly as before.

What the workflow does, in order:

1. `vercel pull --environment=preview --git-branch=uat`: the preview environment's variables for `uat` (`FOOTBALL_DATA_API_KEY`, `NEXT_PUBLIC_SITE_URL`; never the production-only `REVALIDATE_TOKEN` or `NEXT_PUBLIC_ADSENSE_CLIENT`).
2. `scripts/uat-env.sh` (issue #202): a sensitive variable pulls as an empty string, so `NEXT_PUBLIC_SITE_URL` is set in the pulled `.vercel/.env.preview.local` to `https://footsimu.com` (the value uat is built with); then any project variable still empty, or a missing `FOOTBALL_DATA_API_KEY`, fails the job by name (never its value). Vercel's own `VERCEL_*` variables are left out.
3. `vercel build` on Node.js 26 (as the Vercel project), with `VERCEL=1` and `VERCEL_ENV=preview`: as on Vercel, a league whose live data can't be loaded fails the build instead of falling back to the sample leagues (`src/lib/leagueData.ts`), so a failed fetch never ships sample data. `FOOTSIMU_SAMPLE_DATA` and `FOOTSIMU_DATA_URL` stay unset.
4. `vercel deploy --prebuilt` (a preview deployment, never `--prod`), then `vercel alias set <deployment> football-simulator-bay.vercel.app`: a prebuilt deployment isn't given the branch's domain the way a Git build is, so the workflow points `uat`'s address at it. Vercel Authentication stays on that address. The job's summary shows the deployment and the commit.

Vercel creates no Git deployment for `uat` at all (issue #283): `"uat": false` in `vercel.json`'s `git.deploymentEnabled`. Before that, every push to `uat` made Vercel create a Git deployment that `scripts/vercel-ignore.mjs` then skipped ("branch uat: built on GitHub Actions (prebuilt deploy), skipped here"; shown as **Canceled**, "Ignored Build Step"), billed as about a minute of build time each. The script still skips `uat` as a second guard. So a merge into `uat` now shows exactly one deployment in the dashboard, the prebuilt one from the workflow. A newer push cancels a deploy still running (the latest commit wins).

To undo only that (bring back the cancelled Git deployment, for instance if Vercel ever started applying `deploymentEnabled` to CLI deployments), remove the `"uat": false` line from `vercel.json` and push to `uat`.

**Secrets.** The workflow needs three repository secrets, set in GitHub (**Settings → Secrets and variables → Actions**): `VERCEL_TOKEN` (a token from Vercel's **Account Settings → Tokens**), `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` (the project's `.vercel/project.json` after `vercel link`, or the project's settings). Without one of them the job fails at its first step and names it, and `uat` stops updating (it has no Git build), so set them before merging a change to this setup.

**Rolling back** needs no Vercel dashboard change:

1. Remove the `"uat": false` line from `vercel.json`'s `git.deploymentEnabled`, and revert the `uat` skip in `decide()` (`scripts/vercel-ignore.mjs`): `uat`'s Git builds run again.
2. Disable or delete `.github/workflows/deploy-uat.yml` (or revert the pull requests that added them).
3. Push to `uat`: Vercel builds it and assigns `football-simulator-bay.vercel.app` to it as before.
