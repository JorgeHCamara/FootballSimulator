# Stored seasons

The 2026 store covers 34 domestic leagues, five continental competitions and nine cups. The Brazilian Série C and Colombian Primera B already have dedicated first-party loaders and keep those formats. The first two snapshots (Premier League and Brasileirão Série A) were captured on 19 December 2026 and the other 46 on 20 December. After the initial ten final scores were confirmed, a second refresh on 20 December recorded 41 more results and five games in progress across 13 competitions. The files contain results and venues, without the raw provider responses.

## Reviewing stored competitions

The app always uses stored competitions. Run this from a local checkout to review the seed files without any configured publication source.

```sh
FOOTSIMU_STORED_SEASONS=all:2026 FOOTSIMU_SEASON_URL=off npm run build
```

Use the same settings when starting the server. The local reader uses the checkout directly so the deployment does not carry the seed files. Use `FOOTSIMU_SEASON_URL=data` for the published store after bootstrap. For a subset, supply a comma-separated list such as `PL:2026,BSA:2026`. The year is the starting year, including 2026/27 split seasons. The selection determines which seasons read from the scheduled data branch. Unselected competitions read the reviewed seed files. With no selection there are no scheduled updates. Explicit sample mode stays available for testing.

The app uses the last reviewed year across a calendar rollover until the next schedule and roster have been registered. It never requests an unreviewed season from a sports provider. The previous domestic seasons available at cutover are frozen in 33 files under `src/data/seasons/<CODE>/2025.json`. These records preserve the old league data, names and fixture IDs including departed clubs. The previous loader had no 2025 J1 records. The app verifies each historical file against `src/data/registry/archives.json` and keys the cache by its SHA-256. To correct a frozen archive, review the complete replacement and its new digest together. Active seasons use the overrides below.

The match page reads the score and status from one season publication. It can lag a game by the import interval, Actions queue time and publication delay. A publication with an invalid digest or incomplete facts cannot replace a cached season. The refresh endpoint checks berths and warms cup and continental caches. It never asks for an external scoreboard.

Use `domestic:2026` for just the 34 leagues, `cups:2026` for the cups or `continental:2026` for the continental competitions. Both the server and publisher expand cup and continental selections to include the domestic leagues used for ratings and later entrants. Selecting Sudamericana also includes Libertadores for its knockout entrants. An individual selection such as `FAC:2026` includes the four English leagues.

## Competition formats and identity

- The [fixture registry](fixture-identities.md) provides all 12,166 domestic table games across 41 tables. `src/data/registry/domestic2026.json` lists reviewed season keys, a team order where it differs from the roster, first-phase IDs, tournament groups and 113 playoff games. Each playoff row contains fixture ID, home ID, away ID and matchday. Playoff games stay outside the league match-page index.
- A season file contains all tournaments and playoff games once, keyed by permanent fixture ID. The configured tournament order gives the current table first. Labels retain the year offset for Liga MX. Season keys remain unchanged for predictions. The loader joins first-phase fixtures for Ecuador, the two groups in Uruguay’s Intermedio and the configured conferences and zones.
- The importer skips only reviewed out-of-scope events such as the MLS All-Star match and Japan’s earlier transitional competition, plus replaced postponements. A new game or playoff draw requires review before import. Check the teams, schedule, registered slots and season keys before enabling a new year. A new calendar year is never silently added to the selection.
- Use reviewed corrections for changes to deductions and group membership. The scheduled feed cannot change these. The importer preserves the configured upheld result for the abandoned Primera Nacional match, while a suspended match stays unplayed.

## Cup draws and continental competitions

- `src/data/registry/continental2026.json` holds 588 table fixtures and 74 knockout fixtures for UCL, UEL, UECL, LIB and SUD. Qualifiers outside the existing simulators stay excluded. Sudamericana has 32 group members and eight additional knockout entrants. Only table participants can receive points deductions.
- `src/data/registry/cups2026.json` pins the roster order, rounds, dates and leg identities of eight domestic cups and the FIFA Intercontinental Cup. The registry contains 825 games, including eight open Coppa Italia slots. A zero on one side leaves it open unless a reviewed winner link resolves it. The simulator cannot record a result for an unresolved slot. The cup loader adds later entrants, divisions and strengths independently of the draw.
- The 2026/27 Coupe de France round of 32 has 16 reviewed games. The feed lists two placeholder hosts. The [Clermont announcement](https://www.clermontfoot.com/coupe-de-france-clermont-recevra-le-mans-fc-ligue-1-en-16es-de-finale) confirms Clermont hosts Le Mans. The [Auxerre announcement](https://www.aja.fr/coupe-de-france-lens-ou-reipertswiller-au-programme-des-16es-de-finale/) confirms the winner of Lens vs Reipertswiller faces Auxerre. `homeWinnerOf` links each host to its previous single-leg fixture. Only a final score or decisive shootout fills that slot. Treat the common 9 January kickoff as provisional until the schedule is confirmed.
- The importer logs newly drawn games and opponents for review while continuing to update known games. It rejects a changed known side or a missing registered game. A completed league phase alone does not stop knockout checks.
- When a draw is confirmed, verify club identities, stable IDs and stage order. Update the roster if needed. Fill an open slot in place, keeping its event ID. For a new fixture add its row to the appropriate round or playoff list, add its facts to the seed and list its ID in `reviewedAdditions` on that competition's registry entry. Only those new IDs may extend a previous publication. Keep the list through rollout. Set `finalId` on continental layouts when the final is registered. Cup finals use the configured final round.
- Coordinate schedule expansions with deployment. The old and new app versions require different complete fixture sets. Pause scheduled writes for the affected selection, test the expanded publication and app together in isolation, then publish and deploy the matching versions together. A mismatched version fails validation. Do not replace an existing publication with a fresh seed.

## Correcting a fixture

The initial facts are in `src/data/seasons/<CODE>/<year>.json`. Each fixture ID joins to the fixed home and away clubs, round and original URL date. The ordered club list and names come from the registries. Save corrections separately in `src/data/overrides/<CODE>.json`. Import jobs must leave that file alone.

For example, an editor could use the following **hypothetical** correction to award a match and replace a club's points deduction.

```json
{
  "version": 1,
  "code": "PL",
  "year": 2026,
  "fixtures": [
    { "id": 401879301, "status": "awarded", "score": { "home": 3, "away": 0 } }
  ],
  "deductions": { "359": 2 }
}
```

- Overrides replace only the fields specified. Remove an override to use the imported facts again. Include a final status and both scores when setting a result. Reopening a game clears its previous score.
- Only `finished` or `awarded` games count in standings. Use `scheduled`, `live`, `postponed` or `suspended` without a score. A postponed game keeps its last known UTC kickoff until a new one is confirmed. A new `utcDate` such as `2027-01-06T19:00Z` changes its kickoff. A `venue` correction changes the ground.
- Deductions are nonnegative points keyed by canonical club ID. A zero override removes a deduction. If a competition has groups, a group correction replaces the entire ordered `groups` array of `{id, teamIds}` entries. Each table participant must belong to exactly one configured group.
- The loader rejects an unknown ID, missing or repeated fixture, invalid date, partial score, unknown field, invalid group or mismatched file identity. It validates the base and then applies the editorial corrections.
- A completed knockout game can also have a separate `penalties` object with distinct nonnegative `home` and `away` scores. A second leg can go to penalties even if the match score is unequal. Use `"penalties": null` in an override to remove the shootout. Reopening a match clears its result and shootout.

Run `FOOTSIMU_SEASON_URL=off node --test src/lib/runtimeSeasons.test.ts src/lib/storedSeason.test.ts src/lib/domesticSeasons.test.ts src/lib/storedCompetitions.test.ts scripts/seasons/publish.test.ts scripts/vercelIgnore.test.ts` before publishing corrections. Check the proposed file diff for unrelated changes.

## Cache and publication

A build reading the local checkout validates each season once per server process. To test published data, set `FOOTSIMU_SEASON_URL` to a public repository root containing both documents. Use a commit-pinned URL for a consistent pair. An explicit root receives no credentials. With the variable unset, the source follows the existing published-data settings, including the default main branch in production. Previews with no explicit root use the deployment’s Git SHA or the `uat` branch for a prebuilt preview without Git metadata. Leave `off` for local use because Vercel functions do not carry the seed files.

With this separate-file source the server reads both files on a cache miss and caches the validated result under the league or cup tag. Repeated calls share it within a request. A missing document or invalid pair fails regeneration, allowing Next.js to retain the last successful page. No sports provider replaces a failed stored-season read. Stored seasons skip the live scoreboard check even under a forced refresh.

Commits limited to the published season, override, snapshot and xG directories skip the production build. Scheduled updates use the separate data branch.

## Scheduled publication

[Import stored seasons](../.github/workflows/import-seasons.yml) runs on `main` every 30 minutes and on changes to the reviewed overrides. It requires a nonempty repository variable `FOOTSIMU_STORED_SEASONS`. Scheduled runs can be delayed by GitHub. There is no per-visitor live polling for these stored results.

- Run `node scripts/seasons/publish.ts` from a checkout with an `origin` remote and Node 22.18 or later for a dry run. This reads the latest data tree and fetches active feeds. It never pushes or contacts the site. Without an explicit selection the local dry run checks all 48 reviewed seasons.
- The job imports only the status, UTC kickoff, final score and any playoff shootout for known games. ESPN is the primary feed. Set the optional Actions secret `FOOTBALL_DATA_API_KEY` to enable football-data.org for the nine eligible leagues after checking that the authenticated response matches the registered season. An invalid or incomplete feed is rejected as a unit. A completed season needs no further provider requests once the final is registered for a knockout competition. The football-data.org fallback covers eligible domestic leagues only.
- The first publication starts with the checked-in season files and needs a valid feed for each ongoing competition. Later runs start from the last publication on `data`. An existing final score is retained on conflict. Review conflicting results in the log and use the override file for actual corrections. If all feeds fail, the run reports a failure but can still publish valid changes to other leagues and reviewed overrides for a previously published season.
- Each changed season is one document at `published/seasons/<CODE>/<year>.json` on `data`, containing both `season` and `overrides`. This keeps the two revisions together on a cache miss. The job makes at most one commit per run, never force-pushes and never checks out or executes code from `data`. The initial commit includes a minimal Vercel configuration disabling Git deployments. A concurrent update requires a fresh run.

### Opt-in rollout after review

1. Once this workflow is on `main`, set the GitHub repository variable `FOOTSIMU_STORED_SEASONS` to `all:2026` or a reviewed subset. This enables scheduled writes immediately. To validate before enabling writes, use the local dry run first. Manual dispatch defaults to dry run. Leave `FOOTSIMU_SEASON_NOTIFY` unset during bootstrap.
2. Check the first successful publication on the public `data` branch, including the deployment guard and the selected season files. Confirm there was no Vercel deployment for it. Keep the branch separate from application branches.
3. Set the same selection and `FOOTSIMU_SEASON_URL=data` for the application build and runtime. Rebuild and verify the stored pages. Set the Actions variable `FOOTSIMU_SEASON_NOTIFY=true` with the existing shared `REVALIDATE_TOKEN` secret and the HTTPS `SITE_URL` (defaults to `https://footsimu.com`). The token goes only to the site. Without notifications the normal cache lifetime applies.
4. To pause imports, clear the GitHub selection. This leaves existing publications readable. The odds and frozen snapshot workflows use the same repository selection. Pause those workflows too if a prolonged pause would make them operate on stale seeds. To deliberately return to the committed seed files, clear the application’s selection and redeploy. This can move the displayed scores backwards. Keep the data branch intact.

For an effective change, the job waits for the public file's SHA-256 before announcing it. The authenticated site checks both the digest and the parsed season before expiring that league's data and outlook tags. League corrections also expire the archive and settled match tags. A cup publication expires only its own draw tag. The refresh job warms those draws and continental data for cache-only readers. A stale or invalid response expires nothing. If retries fail after a push, review the logged unconfirmed notices. For a still-current notice, repeat the authorized GET to `/api/revalidate/leagues?publish=season:<CODE>:<year>:<sha>:<scope>` with the bearer token. A no-change run does not repeat announcements.
