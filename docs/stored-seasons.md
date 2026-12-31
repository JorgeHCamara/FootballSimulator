# Stored seasons

## Brazilian state championships, 2027

Four championships use ESPN at import time. The other seven use their federation pages directly. Select `estaduais:2027` for all eleven or `all:2026,estaduais:2027` for the complete store. A deployment with an explicit 2026-only selection will keep serving the reviewed 2027 seeds. Preview bootstrap can add missing publications alongside an existing store. It verifies existing publications without replacing them. The eleven simulators are prerendered in three languages. The UAT build checks all 33 routes before deployment with `node scripts/check-static-estaduais.mjs`. Each page contains a reviewed schedule. On opening the simulator the browser requests the public season bundle once, using normal HTTP caching. Reload for later changes. An unavailable or invalid bundle leaves the reviewed schedule playable and displays a warning. No state publication sends a Vercel cache notice or triggers a build.

The static routes reuse the normal simulator, starting ratings, club badges and local scenario storage. They share scenarios with ?r= links. No state club, match or odds pages are advertised. Existing detail links redirect to the simulator. To add a competition, register its literal route, extend the redirect and build checks, and test that the browser accepts the same season and playoff fixtures as the importer. The scheduled importer runs from the default branch. A UAT deployment bootstraps missing seasons but does not update existing results.

| Code | Route | Source | First stage | Rules |
| --- | --- | --- | --- | --- |
| BRSP | /paulista | bra.camp.paulista | 16 clubs, 64 games | [FPF](https://futebolpaulista.com.br/Repositorio/Noticia/33619/9551_0.pdf) |
| BRRJ | /carioca | bra.camp.carioca | 2 groups of 6, 36 games | [FERJ](https://ferj360.com.br/carioca/uploads/regulamento_152.pdf) |
| BRRS | /gaucho | bra.camp.gaucho | 2 groups of 6, 36 games | [FGF](https://www.fgf.com.br/public/uploads/noticias/fgf-9ea24c72ea7aea1ee281631c32d883c3.pdf) |
| BRMG | /mineiro | bra.camp.mineiro | 2 groups of 6, 36 games | [FMF](https://fmf.com.br/VerNoticia.aspx?e=79900F416E2717C59C5C0B9E1C965852) |
| BRSC | /catarinense | [FCF](https://fcf.com.br/competicoes/2027/735/) | 10 clubs, 45 games | [Regulations](https://fcf-com-br-media.s3.amazonaws.com/wp-content/uploads/2026/12/10100646/REC.-SERIE-A-de-2027.1.pdf) |
| BRAL | /alagoano | [FAF](https://fafalagoas.com.br/campeonato/alagoano-seria-a-2027) | 8 clubs, 28 games | [Regulations](https://www.fafalagoas.com.br/downloads/regulamento_especifico_campeonato_alagoano_serie_a_2027_20261209_150353_41bbec.pdf) |
| BRPR | /paranaense | [FPF](https://federacaopr.com.br/campeonato/profissional/2027/103/) | 2 groups of 6, 36 crossover games | [Regulations](https://federacaopr.sfo3.digitaloceanspaces.com/wp-content/uploads/2026/11/24204044/REC_Paranaense_2027-1.pdf) |
| BRBA | /baiano | [FBF](https://www.fbf.org.br/competicoes/1/2027/465) | 10 clubs, 45 games | [Regulations](https://fbf.org.br/documentos/regulamento/202610221040reg_seriea_2027_211026.pdf) |
| BRCE | /cearense | [FCF](https://www.futebolcearense.com.br/2023/campeonato.asp?id=439) | 10 clubs, 45 games | [Regulations](https://www.futebolcearense.com.br/2010/downloads/arquivos/arquivo_11242.pdf) |
| BRGO | /goiano | [FGF](https://www.fgf.esp.br/pt/competicoes/jogos.php?q=1907) | 12 clubs, 48 games | [Technical council](https://www.fgf.esp.br/pt/noticias/view.php?q=25528) |
| BRPE | /pernambucano | [FPF-PE](https://fpf-pe.com.br/pt/competicoes/jogos.php?q=1904) | 10 clubs, 45 games | [Regulations](https://fpf-pe.com.br/assets/uploads/179704574016.pdf) |

Pernambuco uses the 2027 title competition (Turno Frevo). The completed Turno Forró determined three entrants. FPF-PE match IDs are offset by 610000000. The [28 December revision](https://fpf-pe.com.br/assets/uploads/179849847924.pdf) supersedes four kickoff times in the original cards. The publisher uses phases 4662–4665 and checks CBF club IDs against the registered schedule. Before the first kickoff only, an unavailable feed may bootstrap the reviewed schedule. Later failures preserve the last publication. The browser retains the same bundled fallback as the other states.

The second phase pairs 3–6 and 4–5 over two legs. First place hosts the winner of 4–5 and second hosts the winner of 3–6 in single semifinals. The higher initial seed hosts the second leg of the final. The last two return to the qualifying Turno Forró. Review shootouts manually if the FPF match list omits them. Starting strengths use 38 [2026 FPF-PE matches](https://fpf-pe.com.br/pt/competicoes/jogos.php?q=1651) and the existing default for teams below the minimum. Badge assets 900000031–900000035 come from [ge’s club artwork](https://ge.globo.com/pe/futebol/campeonato-pernambucano/).

The BRPR, BRBA, BRCE and BRGO feeds run only in the existing publisher. Each uses the federation match number plus the competition ID times 10 million. The [FGF detailed schedule](https://www.fgf.esp.br/assets/uploads/file/2027%20-%20GOIAN%C3%83O%20-%20TABELA%20DETALHADA.pdf) supplies the last two rounds until they appear on the score page. These 12 pairings retain IDs 609000000–609000011. Verify any FGF badge filename changes, as the federation omits away labels. Times use UTC−3. For an unassigned kickoff in [Bahia](https://fbf.org.br/documentos/noticia/202612201237tab_seriea_2027_201226_4a%20rod.pdf) or Goiás, kickoffTbd hides the sorting date. Scores are held for three hours after kickoff. Review postponements and shootouts missing from the source.

Paraná keeps quarterfinals and semifinals within groups, with two legs throughout. Bahia uses single matches for both title rounds. Ceará uses single semifinals and a two-legged final. Goiás ranks all 12 together, with single quarterfinals following Vila Nova’s promotion and two legs thereafter. Only the championship path is simulated. Placement and relegation playoffs and disciplinary tiebreaks are excluded. The 25 additional local crests came from the four federation sites above.

For BRSC and BRAL the fixture registry freezes first-phase rounds and home/away club IDs. The official match number plus 550000000 (FCF) or 560000000 (FAF) identifies each game. The importer checks pairings before updating times and scores. Both sites list local times at UTC−3. FCF marks completed games. FAF does not expose a full-time flag on the list, so scores are held for three hours after kickoff. Check postponed matches and shootouts manually if the federation omits the outcome or changes markup. The existing draw validator checks title ties. Both championships use a four-team bracket and two-legged final. BRSC uses single semifinals and first-phase seeding. BRAL uses two-legged semifinals and cumulative seeding. Two-team head-to-head follows goals scored. The simulator excludes the separate third-place match.

The four additions use the offseason model on 2026 [Paraná](https://federacaopr.com.br/campeonato/profissional/2026/33/), [Bahia](https://www.fbf.org.br/competicoes/1/2026/433), [Ceará](https://www.futebolcearense.com.br/2023/campeonato.asp?id=422) and [Goiás](https://www.fgf.esp.br/pt/competicoes/jogos.php?q=1643) scores (first phase only for Goiás).

Starting strengths use the offseason model on [2026 FCF results](https://fcf.com.br/competicoes/2026/686/) and [2026 FAF results](https://fafalagoas.com.br/campeonato/alagoano-2026), including all reported phases. Clubs below the model's eight-game threshold use its default. The eight new local badge sets (900000002–900000009) came from the 2027 FCF and FAF competition pages linked above.

For the other four competitions, the first-stage schedule and group membership were registered on December 23, 2026 from ESPN scoreboards and standings. Matchdays stay fixed when kickoff times move. The 2027 roster uses canonical club IDs, including Ferroviária (ESPN 18126 maps to 17326). Starting ratings use the 2026 results through buildLeaguePriors. All 70 registered clubs have local badges.

Only the championship bracket is imported. Other trophies and separate relegation tournaments are outside this simulator. Check new stage tags against the ESPN feed before accepting a new draw. The importer validates participants against the completed table and preceding ties. Confirm the number of Paulista final legs before the draw (article 14 allows either format). The simulator uses two provisionally. Disciplinary tiebreaks are unavailable. State memberships do not create national divisions in Career or My World.

To test locally, run `node --test src/lib/estaduais.test.ts`. Set `FOOTSIMU_SEASON_URL=off` for a local seed review. A dry run with `FOOTSIMU_STORED_SEASONS=estaduais:2027` and `node scripts/seasons/publish.ts` compares the published records and ESPN without pushing.

## 2026 coverage

The 2026 store covers 34 domestic leagues, five continental competitions and nine cups. The Brazilian Série C and Colombian Primera B already have dedicated first-party loaders and keep those formats. The first two snapshots (Premier League and Brasileirão Série A) were captured on 19 December 2026 and the other 46 on 20 December. After the initial ten final scores were confirmed, a second refresh on 20 December recorded 41 more results and five games in progress across 13 competitions. A third refresh confirmed the five remaining results, including Lens 2–0 Reipertswiller. The files contain results and venues, without the raw provider responses.

## Reviewing stored competitions

The app always uses stored competitions. Run this from a local checkout to review the seed files without any configured publication source.

```sh
FOOTSIMU_STORED_SEASONS=all:2026 FOOTSIMU_SEASON_URL=off npm run build
```

Use the same settings when starting the server. The local reader uses the checkout directly so the deployment does not carry the seed files. Use `FOOTSIMU_SEASON_URL=data` for the published store after bootstrap. For a subset, supply a comma-separated list such as `PL:2026,BSA:2026`. The year is the starting year, including 2026/27 split seasons. The selection determines which seasons read from the scheduled data branch. Unselected competitions read the reviewed seed files. Hosted deployments and the importer default to all 48 reviewed seasons. Explicit sample mode stays available for testing.

The app uses the last reviewed year across a calendar rollover until the next schedule and roster have been registered. It never requests an unreviewed season from a sports provider. The previous domestic seasons available at cutover are frozen in 33 files under `src/data/seasons/<CODE>/2025.json`. These records preserve the old league data, names and fixture IDs including departed clubs. The previous loader had no 2025 J1 records. The app verifies each historical file against `src/data/registry/archives.json` and keys the cache by its SHA-256. To correct a frozen archive, review the complete replacement and its new digest together. Active seasons use the overrides below.

The match page reads the score and status from one season publication. It can lag a game by the import interval, Actions queue time and publication delay. A publication with an invalid digest or incomplete facts cannot replace a cached season. The refresh endpoint checks berths and warms cup and continental caches. It never asks for an external scoreboard.

Use `domestic:2026` for just the 34 leagues, `cups:2026` for the cups or `continental:2026` for the continental competitions. Both the server and publisher expand cup and continental selections to include the domestic leagues used for ratings and later entrants. Selecting Sudamericana also includes Libertadores for its knockout entrants. An individual selection such as `FAC:2026` includes the four English leagues.

## Competition formats and identity

- The [fixture registry](fixture-identities.md) provides all 12,166 domestic table games across 41 tables. `src/data/registry/domestic2026.json` lists reviewed season keys, a team order where it differs from the roster, first-phase IDs, tournament groups and 113 playoff games. Each playoff row contains fixture ID, home ID, away ID and matchday. Playoff games stay outside the league match-page index.
- A season file contains all tournaments and playoff games once, keyed by permanent fixture ID. The configured tournament order gives the current table first. Labels retain the year offset for Liga MX. Season keys remain unchanged for predictions. The loader joins first-phase fixtures for Ecuador, the two groups in Uruguay’s Intermedio and the configured conferences and zones.
- The importer skips only reviewed out-of-scope events such as the MLS All-Star match and Japan’s earlier transitional competition, plus replaced postponements. New domestic league fixtures and unrecognised playoff formats require review. Check the teams, schedule, registered slots and season keys before enabling a new year. A new calendar year is never silently added to the selection.
- Use reviewed corrections for changes to deductions and group membership. The scheduled feed cannot change these. The importer preserves the configured upheld result for the abandoned Primera Nacional match, while a suspended match stays unplayed.

## Cup draws and continental competitions

- `src/data/registry/continental2026.json` holds 588 table fixtures and 74 knockout fixtures for UCL, UEL, UECL, LIB and SUD. Qualifiers outside the existing simulators stay excluded. Sudamericana has 32 group members and eight additional knockout entrants. Only table participants can receive points deductions.
- `src/data/registry/cups2026.json` pins the roster order, rounds, dates and leg identities of eight domestic cups and the FIFA Intercontinental Cup. The registry contains 825 games, including eight open Coppa Italia slots. A zero on one side leaves it open unless a reviewed winner link resolves it. The simulator cannot record a result for an unresolved slot. The cup loader adds later entrants, divisions and strengths independently of the draw.
- The 2026/27 Coupe de France round of 32 has 16 reviewed games. The feed lists two placeholder hosts. The [Clermont announcement](https://www.clermontfoot.com/coupe-de-france-clermont-recevra-le-mans-fc-ligue-1-en-16es-de-finale) confirms Clermont hosts Le Mans. The [Auxerre announcement](https://www.aja.fr/coupe-de-france-lens-ou-reipertswiller-au-programme-des-16es-de-finale/) confirms the winner of Lens vs Reipertswiller faces Auxerre. `homeWinnerOf` links each host to its previous single-leg fixture. Only a final score or decisive shootout fills that slot. Treat the common 9 January kickoff as provisional until the schedule is confirmed.
- Automatic draws are stored as `season.draw` in the same publication as the scores. Each entry fixes the fixture ID, round, two registered club IDs and leg number. The importer accepts an explicit provider stage or a known open slot, checks the season, and verifies qualification against stored results and editorial corrections. It never creates a club or changes its name or URL. Both legs must be present with reversed hosts. A game moving date keeps its original ID.
- In knockout cups, the previous round must have decided both participants. The fixed Coppa Italia bracket is checked before filling slots. For the Champions League, Europa League and Conference League the importer waits for the completed league table, checks seeded pairings and follows aggregate and penalty winners through the final. A completed league phase alone does not stop knockout checks.
- Missing opponents, unknown stages or clubs, unproven winners, new entrants and unsupported formats stay under review. Inspect the competition and event IDs in the import log. A rejected proposal leaves existing results eligible for updates. Missing registered fixtures and changes of their participants block the affected feed. The application repeats the checks when reading a publication.
- For manual additions outside automatic registration, verify club identities, stable IDs and stage order. Update the roster if needed. Fill an open slot in place, keeping its event ID. For a new fixture add its row to the appropriate round or playoff list, add its facts to the seed and list its ID in `reviewedAdditions` on that competition's registry entry. Only those IDs may be copied from a changed seed into an existing publication. Keep the list through rollout. Set `finalId` on continental layouts when the final is registered. Cup finals use the configured final round.
- Coordinate manual schedule expansions with deployment. The old and new app versions require different complete fixture sets. Pause scheduled writes for the affected selection, test the expanded publication and app together in isolation, then publish and deploy the matching versions together. A mismatched version fails validation. Do not replace an existing publication with a fresh seed.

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

A build reading the local checkout validates each season once per server process. To test published data, set `FOOTSIMU_SEASON_URL` to a public repository root containing both documents. Use a commit-pinned URL for a consistent pair. An explicit root receives no credentials. By default, preview and production deployments read active seasons from the public `season-data` branch. An explicit `FOOTSIMU_DATA_URL` still selects a custom repository unless `FOOTSIMU_SEASON_URL=data` is set. Archives and unselected seeds follow the repository source, using the deployment SHA or `uat` for a prebuilt preview without Git metadata. Leave `off` for local use because Vercel functions do not carry the seed files.

With this separate-file source the server reads both files on a cache miss and caches the validated result under the league or cup tag. Repeated calls share it within a request. A missing document or invalid pair fails regeneration, allowing Next.js to retain the last successful page. No sports provider replaces a failed stored-season read. Stored seasons skip the live scoreboard check even under a forced refresh.

Commits limited to the published season, override, snapshot and xG directories skip the production build. Scheduled updates use the separate `season-data` branch.

## Scheduled publication

[Import stored seasons](../.github/workflows/import-seasons.yml) runs on `main` every 30 minutes and on changes to overrides, seeds, registries, importer scripts and the workflow itself. Scheduled runs can be delayed by GitHub. There is no per-visitor live polling for these stored results.

- Run `node scripts/seasons/publish.ts` from a checkout with an `origin` remote and Node 22.18 or later for a dry run. This reads the latest data tree and fetches active feeds. It never pushes or contacts the site. Without an explicit selection the local dry run checks all 48 reviewed seasons.
- The job imports status, UTC kickoff, final scores, shootouts and validated draw registrations. ESPN is the primary feed. Set the optional Actions secret `FOOTBALL_DATA_API_KEY` to enable football-data.org for the nine eligible leagues after checking that the authenticated response matches the registered season. An invalid or incomplete feed is rejected as a unit. A completed season needs no further provider requests once the final is registered for a knockout competition. The football-data.org fallback covers eligible domestic leagues only.
- The first publication starts with the checked-in season files and needs a valid feed for each ongoing competition. Later runs start from the last publication on `season-data`. An existing final score is retained on conflict. Review conflicting results in the log and use the override file for actual corrections. If all feeds fail, the run reports a failure but can still publish valid changes to other leagues and reviewed overrides for a previously published season.
- Each changed season is one document at `published/seasons/<CODE>/<year>.json` on `season-data`, containing both `season` and `overrides`. This keeps the two revisions together on a cache miss. The job makes at most one commit per run, never force-pushes and never checks out or executes code from `season-data`. The initial commit includes a minimal Vercel configuration disabling Git deployments. A concurrent update requires a fresh run.

### Activation and rollback

1. The first deployment from `uat` runs `node scripts/seasons/publish.ts --bootstrap` before the Vercel build. All 48 seasons must validate before the first push. Failures leave the previous deployment in place. A repeat deploy verifies the existing files without fetching sports feeds, changing the branch or contacting production. Only this separate setup job needs write access in the UAT workflow.
2. Check the public `season-data` branch for 48 bundles and its deployment guard. The name avoids a Git conflict with the existing `data/…` namespace. Keep the publication branch separate from application branches. Verify that no Vercel build ran for it.
3. Promote the tested workflow to the default branch, `main`, for recurring imports. GitHub does not schedule workflows from UAT. A push including the workflow starts an import, then GitHub schedules runs at minutes 03 and 33 UTC. Manual dispatch defaults to a dry run. The importer, odds and frozen snapshot jobs default to `all:2026`. Keep any custom `FOOTSIMU_STORED_SEASONS` selection aligned in Actions and the hosting environment.
4. Cache notifications use the existing shared `REVALIDATE_TOKEN` and HTTPS `SITE_URL` (default `https://footsimu.com`). Only the site receives the token. Without that secret or with `FOOTSIMU_SEASON_NOTIFY=false`, the normal cache lifetime applies. The protected UAT preview follows its own cache lifetime.
5. Set the Actions variable `FOOTSIMU_SEASON_PAUSED=true` to pause imports while retaining published reads. Pause snapshot jobs too during a prolonged outage. To return to repository seeds, set `FOOTSIMU_STORED_SEASONS=off` on the site and redeploy. This may move scores backwards. Keep the publication branch intact.

For an effective change, the job waits for the public file's SHA-256 before announcing it. The authenticated site checks both the digest and the parsed season before expiring that league's data and outlook tags. League corrections also expire the archive and settled match tags. A cup publication expires only its own draw tag. The refresh job warms those draws and continental data for cache-only readers. A stale or invalid response expires nothing. If retries fail after a push, review the logged unconfirmed notices. For a still-current notice, repeat the authorized GET to `/api/revalidate/leagues?publish=season:<CODE>:<year>:<sha>:<scope>` with the bearer token. A no-change run does not repeat announcements.

### Reviewing an ESPN home and away reversal

Confirm the designation with the organiser or clubs. The venue alone does not determine the host. For [Les Ulis against Lorient](https://www.fclorient.bzh/coupe-de-france-co-les-ulis-fc-lorient-au-stade-du-moustoir/), Les Ulis borrowed the Stade du Moustoir. Keep the registered tie and URL intact. Record the venue in the cup overrides and add the fixture ID to `espnReversals` in the competition's season registry with the two canonical IDs in home, away order. Only the exact reverse pair is normalized. Scores and penalties follow each club. The canonical feed order continues to work.

After initial publication, an invalid ESPN participant, kickoff, status or score on a known fixture keeps its previously published facts. Look for `kept stored fixture` in the logs. A complete alternative feed takes precedence over a partial one. Otherwise the competition is flagged for review and independently validated updates can still publish. Missing or duplicate rows and invalid bracket dependencies still fail full validation. The first publication requires a complete feed.
