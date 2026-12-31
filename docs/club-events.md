# Club events in Career and My World

The two modes share the rules in [clubEvents.ts](../src/engine/clubEvents.ts). Each save has its own seed and event history. The first possible event affects season two. Existing saves start at their next season boundary. No event changes a completed table, an imported match or a pending decision.

## Annual update

After the last matches and playoffs, finish ordinary [club evolution](club-evolution.md) for the entire world. Use that snapshot to test eligibility. Then apply the installment for the next season, before sorting squads, preparing offers or setting next year's strengths. Career uses actual movement between divisions. My World uses the winners of both Argentine tournaments and makes a single annual draw. Clubs leaving the simulated ladder receive no installment. The clock keeps running while they are away.

The following rates are per eligible club per offseason. Numbers in each schedule are nominal points for consecutive seasons. Q means Overall, B means Resources and M is the median B in the division just completed, including departing clubs. A title means an official league championship in any division.

| Event | Rate | Conditions | Q | B |
|---|---:|---|---|---|
| Takeover | 0.08% | No title, B below 80 and at most M + 2 | 0, +0.75, +1.25, +0.5 | +4, +3, +2, +1 |
| Investment | 0.30% | No title, B below 80, promoted or top half | 0, +0.35, +0.25 | +2, +1.5, +0.5 |
| Golden generation | 0.12% | Q below 87 | +0.5, +1.25, +1, +0.5 | — |
| Sporting project | 0.30% | No title, Q below 85, promoted or consecutive top halves | +0.5, +0.75, +0.5 | — |
| Recruitment | 0.25% | No title or relegation, Q below 85 | +1, +0.25 | — |
| Financial crisis | 0.60% | B ≥ 40 and either relegation, B ≥ Q + 4 or bottom third with B ≥ M | −0.5, −1, −0.5 | −2, −2, −1 |
| Board instability | 0.60% | No title and either relegation or a miss of at least 20% of the field relative to the preseason prediction | −1, −0.5 | — |
| Investor withdrawal | 2.00% | Fourth through sixth seasons after funding ended, with no intervening event | −0.25, −0.5 | −2, −1 |

- The draw uses the save seed, mode, rules version, first affected season and stable club key. Each event has its own fixed interval. Failed conditions leave the interval empty. The selected club, match RNG and order of clubs play no part in that draw.
- No events overlap. Leave three complete seasons after an event, five between negative events and ten seasons between starts of the same type.
- To receive a sporting installment from a takeover, opening Resources must be within two points of opening Overall or higher. For investment the margin is five. The check uses the values before the year's update, so a cash increase cannot unlock recruitment in the same step.
- Above 84, gains fade linearly to zero at 99. Below 45, losses fade to zero at 30. Apply this to the ordinary value. Clamp total annual movement from the opening value to −3 through +5 Overall and −2 through +4 Resources. Unused points expire. Save momentum from the net Overall change once.
- Reputation responds to the existing sporting results. Events give no direct points for prestige, individual votes or player growth. They can indirectly change future results and the environment for player development and transfers.

## News and storage

A promotion or return to the top half after a bottom-half season can turn the wording of an investment or project into a revival when Reputation is at least 75 and exceeds Q by at least ten. Career also reports verified Champions League and Libertadores wins at preseason continental contention below 0.25. Both stories use existing evidence without another reward.

My World opens club news when the player starts the next season. Each edition shows every matching story, with the player's club first. The dashboard and past seasons' ratings open the archive. Countries selects which stories appear across editions. An absent `newsCountries` field follows the whole world, and an empty list mutes automatic news. The choice survives a match undo and never changes the event journal. Seasons without matching stories skip the popup.

In Career, the agent asks which countries to follow after the first season recap and again after a move to another country. The default covers the club's continent. The Career save keeps the selected countries or `all` and the country of the last club the agent asked about. Players can change coverage from News between decisions.

Career shows up to three matching stories after the recap, with the player's own club first and an option to see all. An empty selection of stories goes straight to the decision. Coverage affects only the display. Follow-ups cover promotions, relegations, top-three finishes and a project's final season. Timelines use the first affected season as year one. No project starts after the last playable season or mandatory retirement.

The optional versioned journal stores one tuple per start and a separate list for continental breakthroughs. Save loading checks dates, types, duplicates and cooldowns without applying any installment. Keep version 1 schedules stable for active projects. The 20-season detail policy for My World match results leaves the event journal intact.

## Replaying the paired title checks

Use the same captured six-country start pack in both My World runs. These commands compare 100 seeds per mode over 50 seasons. Both Argentine titles count. The offline controls never enter browser saves.

```sh
for policy in off full; do
  CLUB_EVENTS=$policy CHECK_TITLES=events node scripts/club-evolution.ts
  CLUB_EVENTS=$policy CHECK_TITLES=events node scripts/club-worlds.ts /path/to/start-pack.json
done
```

Without the title check, the scripts continue through season 100. The playable My World limit stays at 50.

## Initial validation

The paired 50-season panel used 100 seeds per mode, dataset 581366c526 and the same six-country start pack. Each row compares events off → on. Title share is the fraction won by the leader in each league, averaged across league histories.

| Mode | Starts per offseason | Leading share | Distinct winners | Histories with a 20-title run | Longest streak |
|---|---:|---:|---:|---:|---:|
| Career | 5.28 | 41.87% → 41.68% | 7.45 → 7.44 | 28 → 37 of 2,400 | 43 → 33 |
| My World | 2.63 | 43.31% → 43.55% | 8.44 → 8.51 | 5 → 5 of 600 | 32 → 25 |

No club swept the entire 50-season panel in its league. In 32 of the 37 long Career streaks the holder had no direct event through the end of that streak. Bayern held all five long My World streaks with events enabled, without a direct event in any of them. Rival clubs and subsequent results can still change. Monitor these tails alongside average title share.

Across a separate 40 pairs per mode through 100 offline seasons, mean Overall, Reputation and Resources each changed by less than 0.06 points at year 100. In 216 paired player careers, average peak OVR moved from 75.59 to 75.41 and average seasons with at least 70% minutes moved from 6.28 to 6.42.

Chromium 156 with the sample build used 3,526,433 of 5,242,880 UTF-16 units (67.26%) for a completed all-country world and a retired Career. The two event journals accounted for 5,457 units. Storage limits vary by browser.

## Phase 4 release validation at 25% isolated-leader reduction

Run the commands above with `CHECK_TITLES=phase4` to select the release seeds. The two modes each used 100 matched pairs of 50-season runs, starting at 183400021 and increasing by 9199. These seeds had no overlap with the previous audits. The first season produces Career qualifiers, leaving 49 editions of each continental cup. My World used a captured six-country pack with 15 divisions. Both modes used Career packet `581366c526`.

Each arrow compares events disabled → enabled. Each league in a save counts once. Share is the leading club's fraction of championships. The 20-title column counts histories containing at least one such streak. Argentina in My World awards two championships per year. Event starts are per simulated year across the whole world, counting only starts within the 50-season window.

| Mode | Leader share | Different winners | 20+ consecutive titles | Longest streak | Starts per year |
|---|---:|---:|---:|---:|---:|
| Career | 41.29% → 41.19% | 7.50 → 7.54 | 14 → 26 of 2,400 | 38 → 34 | 5.26 |
| My World | 42.97% → 43.57% | 8.52 → 8.48 | 5 → 11 of 600 | 30 → 26 | 2.58 |

Career saw a 0.50 percentage point rise in long streaks. With events on, 25 of 26 streak holders had received no direct event through the end of the streak. Independiente Medellín received a sporting project. Other clubs' events can still change qualification, relegation and opponents. Including the two earlier integration panels gives 57 → 60 across 7,200 league histories per setting. Monitor Paraguay, which contributed 10 → 16 of those histories. These comparisons do not establish that the event rates systematically favour champions.

Distinct Champions League winners averaged 18.98 → 19.41, and Libertadores winners averaged 22.92 → 23.02. The tests replaying a paused international tournament check that the event journal and club development remain unchanged through the final recap.

My World saw a 1.00 percentage point rise in long streaks. Bayern held nine, Dortmund and Inter one each. None received a direct event through the streak. Monitor Bayern in future panels. No club swept all 50 seasons in either mode.

| Season 50 mean | Overall | Reputation | Resources |
|---|---:|---:|---:|
| Career | 67.70 → 67.75 | 52.53 → 52.53 | 66.37 → 66.40 |
| My World | 65.27 → 65.30 | 42.38 → 42.42 | 64.26 → 64.30 |

The sample build stored a completed six-country world and a retired Career in 3,536,167 of 5,242,880 UTF-16 units (67.45%) in Chromium. Event journals used 5,237 units. The browser checks exercised quota failures and retries in both modes.

## Isolated-leader follow-up

Use `CHECK_TITLES=leader` and `CLUB_EVENTS=full` with both replay commands above. The comparison used 100 fresh seeds per mode (512700019 + 9323 × i for i from 0 to 99), with no overlap among 2,070 archived seeds. Both sides used the same data, events and 50-season window. My World ran all six countries together. The baseline used the engine from f9c8549 with the same seed list.

Each arrow compares 25% → 40% reduction of the effective domestic lead above six points after full squad turnover. Each league history counts once at each threshold. Both Argentine championships count in My World.

| Mode | Histories | Leader share | Different winners | 20+ consecutive | 25+ consecutive | Longest run |
|---|---:|---:|---:|---:|---:|---:|
| Career | 2,400 | 41.05% → 41.04% | 7.55 → 7.56 | 22 → 16 | 5 → 2 | 33 → 29 |
| My World | 600 | 42.79% → 42.41% | 8.45 → 8.45 | 4 → 2 | 2 → 0 | 34 → 21 |

Bayern's My World title share fell from 61.02% to 58.38%, with four → two runs of at least 20 titles. In Career, Paraguay recorded five → four such histories, but its mean leading share rose from 43.26% to 46.64%. Continue monitoring Paraguay. Long streaks are rare and these estimates vary across seeds. Approximate paired 95% intervals for the change in the 20-title rate span −0.77 to +0.27 percentage points in Career and −1.14 to +0.48 in My World, grouping leagues by seed.
