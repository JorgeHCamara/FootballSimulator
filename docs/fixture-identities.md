# Domestic fixture identities

Phase 2 adopts existing event IDs as FootSimu fixture IDs. It leaves scores and kickoff times with the live loaders until the stored-season pilot. No new requests, schedules or data commits run in production.

## Published fixtures

`src/data/registry/fixtures2026.json` records the 2026 and 2026/27 domestic table games from the Phase 1 production-mode build on 19 December 2026. It contains 12,166 games in 41 tables across 34 competitions. The two first-party leagues already supply their own IDs. Cup draws, continental tournaments and play-offs are separate from these tables.

Each season uses its existing prediction key, including a tournament suffix where appropriate. The rows are `[id, homeId, awayId, matchday, publishedLocalDate]`. The last field preserves the original match URL after a postponement. Kickoff and the current canonical URL still follow the live schedule. A previous published URL can redirect by verified identity even after a move of more than 21 days. Other unregistered dates keep the existing proximity rule.

- Keep each ID, matchday and published date when a fixture moves. A known ID with different participants requires review. Never regenerate the registry from a later fixture sort.
- For a replacement ESPN event, verify both teams, orientation, stage and season. Add the new event number as a key under `espnAliases` in `fixtureProviders.json` with the original ID as its value. Requests for xG use the external number. Storage uses the original one.
- For a new season, add a new schedule alongside the old one and register it in `fixtureRegistry.ts`. Preserve the club identities from the [club registry](club-registry.md). A season without a registered schedule continues through the existing primary loader. Only add `teamIds` to a reviewed complete double round robin, in the original team order. These are the only schedules eligible for the backup.
- The registry is server-side. The engine, simulations and browser still receive ordinary teams and fixtures.

## Reviewing football-data.org

Run `node scripts/review-football-data.ts PL /path/to/matches.json` with a saved v4 competition matches response. It prints the proposed provider-to-FootSimu club and event IDs. It reads one local file and writes no registry data. Keep credentials and raw responses outside the repository.

The current nine eligible competitions are PL, ELC, PD, BL1, SA, FL1, PPL, DED and BSA. The loader requires the complete regular season and a one-to-one roster. For clubs without a verified provider ID it requires a unique normalized roster name, short name or alias. Each club must also match a published date or round against a majority of distinct opponents. Each ordered pairing must occur exactly once. A matchday or kickoff alone can never identify a fixture.

Check proposed mappings before adding verified numbers to `providerIds.json` for clubs and `fixtureProviders.json` for events, under `footballData`. The event table starts empty. A known event mapping must agree with its pairing. Unknown clubs, mixed seasons, ambiguous schedules, cancelled games and unregistered playable knockout fixtures reject the response. The production loader reports the failure and preserves the previous page on failed regeneration. No automatic registry edits occur.

The source remains `football-data` for diagnostics. Its reconciled regular season uses the original `CODE:espn:year` namespace for predictions, priors, cross-competition joins, snapshots and xG. Older saves made specifically under the raw backup provider's numeric keys are left untouched. Legacy V1 and V2 links still decode using the original sorted ID order. They lack the provider and fixture identities needed to safely reinterpret old backup-only links. New league links also check IDs and participants, ignoring dates, scores and matchdays.

## Verification

Run `node --test src/lib/fixtureRegistry.test.ts src/lib/brazil2027.test.ts src/lib/share.test.ts` and the standard type, full test, build and trace checks. The fallback tests use reconstructed responses. Verify current external mappings with an authenticated export before rollout.
