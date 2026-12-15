# Club and competition identities

The catalogue lives under `src/data/registry`. It is read on the server and by the search, Career and My World build scripts. The application keeps the existing compact browser payloads.

* `competitions.ts` maps stable competition codes to permanent numeric keys. Codes remain in route, cache and save formats. For instance, the Premier League is 1 and the FA Cup is 42.
* `clubs.json` contains a record per identity. The original club numbers were retained where possible. Never recycle a retired number, assign IDs by sorting names, or infer country of origin from a club's division. The country field is the competition association where only that is known.
* `2026.json` contains the ordered club IDs of each 2026 or 2026/27 competition. League membership is separate from cup participation. Cup entries reflect known ties at the time of import, excluding possible entrants loaded for draws. Always use the live draw for current fixtures and additional entrants.
* `serieC.json` maps the old local Brazilian IDs to club IDs. Only translate at the corresponding boundary. A bare 20043 is Volos, while the CBF's 20043 is Maranhão (9303). The CBF's 20024 is Guarani (3448), while 20024 in the Europa League identifies Ararat-Armenia.
* `worldIds.json` is the allowlist for previously shared My World results. Update it offline with `npm run world-clubs`. It retains old links as clubs move.

## Data and maintenance

The first import used the domestic teams already in FootSimu's frozen league files, first-party seasons and My World lists, plus the rendered FootSimu cup and continental simulator team lists and draws on 15 December 2026. The archived records come from the quiz tables and Past Winners files. These are identity references. Existing source terms for fixture data, historical records, trademarks and crest images still apply.

## Club profiles

[Club references](club-sources.csv) lists a starting reference for each registry ID, the French association number where used, and any fields still awaiting evidence. Keep references outside the application data. This snapshot is maintained offline. It adds no provider requests during matches, page views or builds.

- Keep the two main colours in `colors.primary` and `colors.secondary`. Use `colors.tertiary` only for a recurring accent. These are editorial display palettes based on crests, kits and club colours where available. Some lower-division palettes are provisional. Exact hex values should not be treated as official brand specifications.
- `city` identifies the home locality. It can differ from the stadium municipality. For clubs from overseas territories, `country` may still identify the cup association.
- `founded` uses the reported foundation year. Reserve sides can use their parent club's year when no independent foundation is recorded, as for Jong PSV. For small associations without a published history, the registered creation date is an approximation. Mergers and re-formations can give a club more than one relevant date.
- `stadium` is a usual home ground or the last known ground for a historical side. An actual fixture's venue always takes precedence. Leave offsite cup grounds out of the profile unless the club also uses them as a home ground.
- `capacity` is the reported spectator capacity of that ground. It can change with renovations and competition rules. Omit it when only stand seating, a single attendance or a different ground's capacity is known.

All 702 clubs in the domestic league lists have all five fields. For cup and historical entries, keep unresolved facts absent until confirmed. To review a club, check both its name and association against its fixture history. In particular, IDs 131564 and 131679 correspond to Primavera in Indaiatuba and Primavera do Leste in the 2026 Brazilian cup draw. The latter's existing display label uses MG. Profile enrichment preserves the labels and save keys.

### References for the December 2026 snapshot

- Wikipedia contributors, linked club profiles and corresponding 2026 or 2026–27 league and cup articles, including the [Coupe de France](https://en.wikipedia.org/wiki/2026%E2%80%9327_Coupe_de_France), [Copa do Brasil](https://en.wikipedia.org/wiki/2026_Copa_do_Brasil) and [French National 3](https://fr.wikipedia.org/wiki/Championnat_de_France_de_football_de_National_3_2025-2026) season tables. [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Individual facts were selected, reconciled across seasons and normalized into the registry format. Each article links to its contributors under page history.
- French Ministry of the Interior, [Répertoire national des associations](https://www.data.gouv.fr/datasets/repertoire-national-des-associations/), RNA Waldec export of 1 October 2026. Match the association number and locality before using the creation year.
- French Ministry of Sports, [Data ES](https://equipements.sports.gouv.fr/explore/dataset/data-es/), consulted December 2026 for municipal grounds. The field `equip_trib_nb` counts places in stands. It cannot establish the total capacity on its own.

## Compatibility

Career recruitment overrides are stored in `careerQuality`. Clubs without one continue to use the calibrated attack and defence priors. The simulation, match odds and My World retain their respective statistical models and saved season state. Keep a dated set of priors by season. Never put a live rating or a player's promotion in the club identity record.

For a new season, add a membership file keyed by the start year, register it in `src/lib/clubRegistry.ts`, update the build season and review the priors and editorial ratings. Keep the existing year in the map. Check the projected changes to club pages and saves before releasing. Search uses the same slug function as the league pages.

## Provider boundaries

The legacy ESPN namespace is the default for existing external club numbers. Put rekeys in `src/lib/providerIds.ts` so teams, match participants, groups, deductions, historical imports and pending cup ties agree. Event IDs and season keys remain in their original namespaces for saved predictions. A newly encountered team can still play before its profile is curated.

The optional football-data.org fallback retains its own saved IDs. Its metadata can be matched by an unambiguous league and season name. Do not join unrelated IDs by number. Another feed needs a verified crosswalk for its clubs and an adapter for its fixture, season and result schema.

## Checks

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run traces:check`. Registry tests cover unique IDs, season joins, optional accents, legacy links, provider aliases and Career migration. The Career data pack includes the formerly missing Maranhão. Do not renumber past Career tables or My World games.
