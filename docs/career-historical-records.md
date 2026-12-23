# Career historical records

**Your career → Historical records** compares a player with selected men's football records at the end of 2025, before the first simulated season. The same panel appears at retirement. Select a holder’s name to open the source. The figures are bundled with the game and work offline. Following a source link is optional.

## Counting rules

- **Clubs** use the club that fielded the player, including loans. Returning to a club adds to the earlier spell even after a change of division. The default season total includes cup games. League-only marks exclude cups and seasons without a league breakdown. A named division also excludes spells in any other division. Historical club archives use different conventions and some include friendlies. The simulation adds only the matches it records.
- **National teams** use senior international appearances and goals. The season total already includes tournament games. The separate World Cup rows count finals tournaments through 2022 as the historical reference, excluding qualifiers.
- **Leagues** compare the highest number of league goals in one season in that division. A season without a league breakdown in an older save is skipped for this comparison. A coverage period on a row identifies the era or available archive. Formats and season lengths can differ.
- **Champions League and Libertadores** track appearances, goals and best single season across clubs. The Champions League reference starts at the group or league stage. Libertadores figures follow the published tournament totals. Shootouts do not count as goals.
- **Ballon d’Or** counts seasons with that award, including the joint FIFA Ballon d’Or years in the historical reference. A standalone FIFA award adds nothing to this total.

A season ending exactly on a record earns a matching notice. The first season above it earns a breaking notice, even when the player went straight past the record. Later improvements update the comparison. Each archived recap stops at the selected season. The calculation reads existing seasons without changing saves, simulation outcomes or legacy points.

## Maintaining the references

[The record book](../src/lib/career/recordBook.ts) stores each holder, figure and source by stable club ID, national team, league code, competition or award. Unlisted clubs receive no invented target. For active players use the last match through 31 December 2025 in the dated log. Check the source's counting convention, list joint holders and state any limited coverage before adding an entry. Run the [records tests](../src/lib/career/historicalRecords.test.ts) and the historical records scenario in [Career browser tests](../e2e/career.cjs).

A few sources disagree. For Real Madrid the game uses [BBC Sport’s 450](https://www.bbc.com/sport/football/44785173) for Cristiano Ronaldo. Madrid counts a deflected free kick for 451. For Bayern it uses [the club’s later count of 568](https://fcbayern.com/de/news/2023/09/auf-esplanade-der-allianz-arena-statue-fuer-fc-bayern-ikone-gerd-mueller) for Gerd Müller. An older club profile lists 566. Dortmund’s [competition table](https://en.wikipedia.org/wiki/List_of_Borussia_Dortmund_records_and_statistics#Player_records) credits Alfred Preißler with 177 goals, while a 2011 club profile credited 168.

## Club research

The [research ledger](career-club-research.csv) covers every playable club in the roster at the time of this review. The starting division groups the research and the club ID follows the team across promotions and relegations. The profile links are starting points for research. The [additional club entries](../src/lib/career/additionalClubRecords.ts) link each published figure to its source.

| Batch | Screened | At least one benchmark |
| --- | ---: | ---: |
| Brazil, Série A through C | 60 | 29 |
| England, Spain, Italy, Germany and France, top flights | 96 | 94 |
| Remaining European top flights | 110 | 54 |
| Other top flights | 214 | 76 |
| Remaining lower divisions | 222 | 111 |
| Total | 702 | 364 |

Screening included automated searches of English and local-language club profiles, records lists and match archives. Many figures rely on secondary sources including Wikipedia. This is a first pass, without independent confirmation from every club. Pages may change over time. Keep goals and appearances separate when updating the ledger.

- **club** uses the source's club-wide total.
- **league** counts league games only. The record book specifies a division or all divisions.
- **period** compares against a limited historical benchmark. Atlético's figures end with 2024/25. The other period entries cover a specific league within the archive below.
- **unavailable** means the review did not establish a comparable figure. That metric stays hidden. A later source can fill the gap.

## Rechecking the league archive

For 58 clubs the reference is the highest total in the named domestic league from 2012/13 through 2024/25. Clubs spent different lengths of time in those divisions. The ledger gives each archive club ID and match count. A club needed at least 175 completed matches with at least 11 distinct player entries per match. Each player appearance counts once, with goals summed by player ID and joint leaders retained.

Use the [Transfermarkt datasets](https://github.com/dcaribou/transfermarkt-datasets) archive with ZIP SHA-256 `ae2270f7820e09329c423a12562f4494e237d0dc1a4624cff21df050e79d5a18`. Extract `games.csv.gz` and `appearances.csv.gz` into one directory. From the repository root run `python3 scripts/check-career-archive.py /path/to/directory` with Node 24 available. This offline check uses the supplied files only. Later archive revisions may contain corrections.
