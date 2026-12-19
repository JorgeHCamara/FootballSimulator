# Stored seasons pilot

Phase 3 includes two snapshots taken on 19 December 2026. The 2026 Brasileirão Série A was complete. The Premier League 2026/27 had 154 finished matches, one in progress and 225 scheduled. Both snapshots were checked against the ESPN loader and the [fixture registry](fixture-identities.md). The seasons contain the match facts and venues, without raw scoreboard responses.

## Running the pilot

The pilot is off by default. To build with the two bundled seasons, run

```sh
FOOTSIMU_STORED_SEASONS=PL:2026,BSA:2026 FOOTSIMU_SEASON_URL=off npm run build
```

Use the same settings when starting the server. To review only Brazil, use `BSA:2026`. The year is the starting year. A pilot applies only to that competition and year, including requests for it as a past season. Other years still use the existing loaders. Sample mode takes precedence. Clear the pilot setting and rebuild to return to the existing live loader.

The files are snapshots. Keep the active-season switch off for live traffic until the scheduled importer and publication checks are running. Other leagues, cups and prior seasons can still use sports APIs. Existing xG, snapshot and continental berth sources retain their own caching policies.

## Correcting a fixture

The mutable facts are in `src/data/seasons/<CODE>/<year>.json`. Each fixture ID joins to the fixed home and away clubs, round and original URL date. The ordered club list and names come from the registries. Save corrections separately in `src/data/overrides/<CODE>.json`. Import jobs must leave that file alone.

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
- Deductions are nonnegative points keyed by canonical club ID. A zero override removes a deduction. If a competition has groups, a group correction replaces the entire ordered `groups` array of `{id, teamIds}` entries. Each club must belong to exactly one configured group. Neither pilot league uses groups.
- The loader rejects an unknown ID, missing or repeated fixture, invalid date, partial score, unknown field, invalid group or mismatched file identity. It validates the base and then applies the editorial corrections. This format currently covers league tables. Knockout ties, shootouts and multi-stage competitions remain outside the pilot.

Run `FOOTSIMU_SEASON_URL=off node --test src/lib/storedSeason.test.ts scripts/vercelIgnore.test.ts` before publishing corrections. Check the proposed file diff for unrelated changes.

## Cache and publication

A local build with bundled files validates each season once per server process. To test published data, set `FOOTSIMU_SEASON_URL` to a public repository root containing both documents. Use a commit-pinned URL for a consistent pair. An explicit root receives no credentials. With the variable unset, the source follows the existing published-data settings, including the default main branch on Vercel.

The server reads both files on a cache miss and caches the validated result under the league tag. Repeated calls share it within a request. A missing document or invalid pair fails regeneration, allowing Next.js to retain the last successful page. No sports provider replaces a failed pilot read. Stored seasons skip the live scoreboard check even under a forced refresh.

Commits limited to the published season, override, snapshot and xG directories skip the production build. The existing league tag and cache lifetime are in place for the pilot. Phase 4 will coordinate scheduled publication on the data branch and invalidation of affected pages, settled records and archives.
