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

My World shows three priority stories and lets the player expand the rest. Career shows one personal story when available and collapses other news. Follow-ups cover promotions, relegations, top-three finishes and a project's final season. Timelines use the first affected season as year one. No project starts after the last playable season or mandatory retirement.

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
