# Club and competition identities

The catalogue lives under `src/data/registry`. It is read on the server and by the search, Career and My World build scripts. The application keeps the existing compact browser payloads.

* `competitions.ts` maps stable competition codes to permanent numeric keys. Codes remain in route, cache and save formats. For instance, the Premier League is 1 and the FA Cup is 42.
* `clubs.json` contains a record per identity. The original club numbers were retained where possible. Never recycle a retired number, assign IDs by sorting names, or infer country of origin from a club's division. The country field is the competition association where only that is known.
* `2026.json` contains the ordered club IDs of each 2026 or 2026/27 competition. League membership is separate from cup participation. Cup entries reflect known ties at the time of import, excluding possible entrants loaded for draws. Always use the live draw for current fixtures and additional entrants.
* `serieC.json` maps the old local Brazilian IDs to club IDs. Only translate at the corresponding boundary. A bare 20043 is Volos, while the CBF's 20043 is Maranhão (9303). The CBF's 20024 is Guarani (3448), while 20024 in the Europa League identifies Ararat-Armenia.
* `worldIds.json` is the allowlist for previously shared My World results. Update it offline with `npm run world-clubs`. It retains old links as clubs move.

## Data and maintenance

The first import used the domestic teams already in FootSimu's frozen league files, first-party seasons and My World lists, plus the rendered FootSimu cup and continental simulator team lists and draws on 15 December 2026. The archived records come from the quiz tables and Past Winners files. These are identity references. Existing source terms for fixture data, historical records, trademarks and crest images still apply.

Keep two principal kit colours in `colors.primary` and `colors.secondary`. Add `colors.tertiary` only for a recurring accent. The hex values are editorial approximations, not official brand specifications. Omit the palette if unknown. The optional city, establishment year, stadium and capacity fields can be filled independently. An actual fixture's venue always takes precedence over a home ground.

Career recruitment overrides are stored in `careerQuality`. Clubs without one continue to use the calibrated attack and defence priors. The simulation, match odds and My World retain their respective statistical models and saved season state. Keep a dated set of priors by season. Never put a live rating or a player's promotion in the club identity record.

For a new season, add a membership file keyed by the start year, register it in `src/lib/clubRegistry.ts`, update the build season and review the priors and editorial ratings. Keep the existing year in the map. Check the projected changes to club pages and saves before releasing. Search uses the same slug function as the league pages.

## Provider boundaries

The legacy ESPN namespace is the default for existing external club numbers. Put rekeys in `src/lib/providerIds.ts` so teams, match participants, groups, deductions, historical imports and pending cup ties agree. Event IDs and season keys remain in their original namespaces for saved predictions. A newly encountered team can still play before its profile is curated.

The optional football-data.org fallback retains its own saved IDs. Its metadata can be matched by an unambiguous league and season name. Do not join unrelated IDs by number. Another feed needs a verified crosswalk for its clubs and an adapter for its fixture, season and result schema.

## Checks

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run traces:check`. Registry tests cover unique IDs, season joins, optional accents, legacy links, provider aliases and Career migration. The Career data pack includes the formerly missing Maranhão. Do not renumber past Career tables or My World games.
