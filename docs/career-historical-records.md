# Career historical records

**Your career → Historical records** compares a player with selected men's football records at the end of 2025, before the first simulated season. The same panel appears at retirement. Select a holder’s name to open the source. The figures are bundled with the game and work offline. Following a source link is optional.

## Counting rules

- **Clubs** use the club that fielded the player, including loans. Returning to a club adds to the earlier spell even after a change of division. The season total includes cup games. Historical club archives use different conventions and some include friendlies. The simulation adds only the matches it records.
- **National teams** use senior international appearances and goals. The season total already includes tournament games. The separate World Cup rows count finals tournaments through 2022 as the historical reference, excluding qualifiers.
- **Leagues** compare the highest number of league goals in one season in that division. A season without a league breakdown in an older save is skipped for this comparison. A coverage period on a row identifies the era or available archive. Formats and season lengths can differ.
- **Champions League and Libertadores** track appearances, goals and best single season across clubs. The Champions League reference starts at the group or league stage. Libertadores figures follow the published tournament totals. Shootouts do not count as goals.
- **Ballon d’Or** counts seasons with that award, including the joint FIFA Ballon d’Or years in the historical reference. A standalone FIFA award adds nothing to this total.

A season ending exactly on a record earns a matching notice. The first season above it earns a breaking notice, even when the player went straight past the record. Later improvements update the comparison. Each archived recap stops at the selected season. The calculation reads existing seasons without changing saves, simulation outcomes or legacy points.

## Maintaining the references

[The record book](../src/lib/career/recordBook.ts) stores each holder, figure and source by stable club ID, national team, league code, competition or award. Unlisted clubs receive no invented target. For active players use the last match through 31 December 2025 in the dated log. Check the source's counting convention, list joint holders and state any limited coverage before adding an entry. Run the [records tests](../src/lib/career/historicalRecords.test.ts) and the historical records scenario in [Career browser tests](../e2e/career.cjs).

A few sources disagree. For Real Madrid the game uses [BBC Sport’s 450](https://www.bbc.com/sport/football/44785173) for Cristiano Ronaldo. Madrid counts a deflected free kick for 451. For Bayern it uses [the club’s later count of 568](https://fcbayern.com/de/news/2023/09/auf-esplanade-der-allianz-arena-statue-fuer-fc-bayern-ikone-gerd-mueller) for Gerd Müller. An older club profile lists 566. Dortmund’s [competition table](https://en.wikipedia.org/wiki/List_of_Borussia_Dortmund_records_and_statistics#Player_records) credits Alfred Preißler with 177 goals, while a 2011 club profile credited 168.
