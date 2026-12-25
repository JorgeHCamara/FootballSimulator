# Shared club evolution

## What changes for players

Career starts a fresh season. My World retains imported fixtures, deductions and scores. Both use the same build-time club packet and own their subsequent timelines. A manual result in My World changes the projection immediately and counts towards the final table. Rolling a fixture, simulating a matchday and completing the season all use the same season strength. Only completing a season develops clubs.

My World's ratings panel distinguishes preseason rank from current projected finish. The season review compares opening strength, preseason rank, finish and next strength. For grouped competitions the table is combined before playoffs. Actual tournament winners receive the champion adjustment, at most once in a year.

Career uses sporting strength immediately in league and cup matches. Promotion affects role requirements immediately. The player-facing squad estimate gives bids two seasons and selection five seasons before phasing out the initial squad over four seasons. Selection still uses the existing trimmed five-year calculation throughout. Above 88, only half of additional Overall counts in the squad comparison. This protects the academy and transfer pathways while allowing newly successful clubs to raise their requirements. The player development, captaincy, supporter, rivalry and national-selection rules are unchanged. Match scores use a separate seeded stream so variable draws in another fixture cannot change the player's production draw.

### Career transfers and league form

First-time arrivals can start well, settle normally or struggle. One draw per player, season and destination determines the adjustment. Crossing countries or continents raises the risk, while prior appearances and adaptability reduce it. A quarter of the last season's role-adjusted form carries into the move. Academy debuts and returns get no adjustment. From 78 to 90 OVR, individual form gradually becomes less volatile and has a slightly higher baseline, including for players who stay.

The league draws its baseline club form and fixtures from the same seed whether the player joins or plays elsewhere. The player draws goal and assist opportunities before matches. The simulation compares these with the role's expected production and combines them with individual form. Defensive roles rely more on individual form because clean sheets depend on the final scores. Relative ability, minutes and squad depth determine the player's influence.

Only the player's own league fixtures can change directly. An increase in expected goals adds a Poisson draw for the difference. A decrease keeps each baseline goal with probability equal to the new rate divided by the old rate. Scores stay within the match limit, and credited goals plus assists cannot exceed the club's actual goals. A good season can still coincide with a worse finish than the year before.

At season end, a regular in good form can offset up to 0.5 points of lost squad quality, scaled by minutes and ability relative to the squad. This cannot produce a net gain or protect a relegated club. The rule applies to returning and continuing players too. Cup matches and My World use their existing calculations.

## Starting a save

The build used for these figures produced `career.d977e09260.txt` for 702 clubs in 36 leagues. The new columns carry a signed form adjustment and a canonical registry ID where it differs from an existing save key. The My World start route reads that same static file and resolves provider IDs through the registry. There are no new network requests, background seasons or runtime data feeds.

* Preseason quality comes from the existing attack and defence priors, league tier and registry squad corrections. The basic log strength is half the natural log of attack divided by defence, plus tier times ln(0.85). The reference interval −0.660603 to 0.365296 corresponds to quality 48–88.
* Overall adds the latest committed drift sample's goal-difference residual. For G games with goal difference D, the adjustment is `clamp(4 × (D − 1.35 × (attack − defence) × G) / (18 + G), −2, 2)`, rounded to tenths. A missing sample adds zero. Freshness is limited by the committed inputs and rebuild cadence.
* Reputation uses the existing honours and tenure score. With no score the estimate is 45% of preseason quality. Resources are a proxy for spending capacity. They start at `Overall − 1 + 0.28 × clamp(Reputation − Overall, −20, 20)`. All attributes stay within 1–99.
* At entry My World freezes the preseason quality before the live residual. Missing priors for imported campaigns fall back to the league standard plus one tenth of the heritage difference from 50. Subsequent preseason assessments use the saved permanent levels. Current projections use completed points and expected points for remaining games. Saving, reloading or changing scores cannot move the original ranking.
* Career's fresh season uses the opening Overall. Actual continental fields come from the previous season, so there is no synthetic continental failure in year one. The seeded bracket records the exit round of every entrant and one winner. Player statistics use their own stream in these tournaments. My World currently schedules domestic cups only. Neither game awards extra development for a domestic knockout cup available only to some clubs.

## Annual calculation

The implementation lives in [clubEvolution.ts](../src/engine/clubEvolution.ts). Membership and the snapshot of opening strengths determine all five indicators. Expected place ranks the field. Domestic contention is `exp((Q − best Q) / 4)`. Continental contention uses the actual field and denominator `6 / prestige`. Prestige is 1 for Champions League and Libertadores, 0.72 for Europa League and Sudamericana and 0.5 for Conference League. Relegation and qualification use opposite logistic curves around their respective cutoff, with scale 3. These indicators measure standing, not calibrated betting probabilities.

Let Q, R and B be opening Overall, Reputation and Resources. Let L be the quality of an average side at the current league tier. Let r be the fraction of the field finishing above this club and s the difference between predicted and actual position divided by the number of opponents. Positive s indicates overachievement.

1. The champion's prize is normally 18, or 9 below the top flight. In Brazilian Série A it is `18 − 4t / (1 + t)`, where t counts Série A titles in the four preceding seasons. The title still carries full reputation credit. Other clubs get `6 − 12r + 10 exp(−5r)`. Lower leagues use 65% of the prize up to 8. A top-flight non-champion subtracts `2 × domestic contention × clamp(prize / 6, 0, 1)`. Add the result to L to obtain the domestic target.
2. Continental evidence C is prestige times 1 for a win, 0.75 for reaching the final, 0.5 for a semifinal, 0.25 for a quarterfinal and zero otherwise. Move the domestic target C of the way towards 98 when below 98 to get P. A missing competition contributes zero. There is no permanent country cap.
3. Overall moves by `confidence × (rate × (P − Q) + 0.025 × (B − Q) + 0.65 × s)`, limited to −3 through +5. Rate is 0.255 for gains and 0.145 for losses. Confidence is 0.55 below the top flight. In the top flight it is 1 for a champion, top-three finish, bottom quarter or deep continental run and 0.48 otherwise.
4. Resources move by `0.20 × (P − B) + 0.012 × (R − B)`, limited to −2 through +4. Higher resources have a small, symmetric effect on the following season's strength.
5. Reputation moves towards the higher of the domestic target and `99C`. A top-flight title targets 99. Other top-flight finishes target `L + 26 exp(−3r) − 53r`. Lower divisions retain `0.48 × (99 − tier)` for champions and `0.48 × (L + 26 − 53r)` otherwise.
   * A Champions League or Libertadores winner closes 14.5% of a positive gap. Domestic champions close `14.5% / (1 + 0.06 × tier)` in the top flight and 14.5% below it. Other top-three finishes close 13.5% through R = 65, tapering linearly to 5.4% at R = 80 and above. Other deep continental runs close 3.5% and ordinary finishes 1.75%.
   * Top-flight losses close 1.2% of the gap plus 0.7 percentage points per poor season in the prior four and up to 0.4 points for negative momentum. Below the top flight these values remain 2.3%, 1.1 and 0.6. Poor means outside the top quarter below the top flight or in the bottom 30% of the top flight. Momentum uses the latest signed Overall change divided by five.
   * Add `4C × (1 − continental contention)` for surprise, scaled linearly from full credit at 85 or below to half at 99. Annual limits remain −2.6 and `5 + 4C`. Only the opening Reputation matters for the tapers. An established club earns less from a first near-miss too. No trophy counter or save migration is required.
6. Career and My World use evolved strength with seasonal attack and defence noise starting at 0.06 on the log scale. The domestic top-flight rule below adjusts this as squads turn over. My World still centres attack and defence geometrically within each division and reduces uncertainty for imported games. A player's form effect scales with minutes, relative ability (±25%) and squad depth (up to 60% less at 88 Overall). Match outcomes remain random.
7. In both modes, a top-flight club that stays up can absorb up to 60% of an Overall loss. Protection grows linearly as the lower of Reputation and Resources rises from 70 to 88. One poor finish in the previous four halves this effect and two remove it. This cushion alone never turns losses into gains. A separate recruitment draw is described below.
8. Career passes promotion places to eligible senior teams. Spanish and Dutch reserves drop below the playable pyramid if the senior team goes down, returning when it goes up. The remaining clubs still play each other home and away. Existing saves keep completed tables and repair illegal promotions at the next data refresh.

### Playing style and squad depth

Style is the geometric mean of attack and goals conceded. A higher value makes games more open. Changing both factors together preserves the strength ratio. Career takes the original style from the save. My World starts each year from the measured style in permanent levels, then centres the resulting match ratings in each division.

Each club draws a log tempo between −0.065 and +0.065 every three years, interpolating linearly between targets. The weight of the targets is `0.9 × (1 − exp(−completed seasons / 3))`. That leaves the opening season unchanged and retains at least 10% of the underlying log style. Targets use the save seed, club ID and period on a separate stream. Reloading a save reproduces the style without storing additional history.

The opening squad already contributes to the starting ratings. From seasons four through seven, top-flight clubs gradually replace it. Depth scales with current Reputation from 85 to 97 and the lower of current Overall and Resources from 80 to 86. The two factors multiply, so losing either form of backing reduces the effect. No team ID, league position or past title is required.

Rotation improves log attack and reduces log concession rate by up to 0.18. Above 89 Overall the standard benefit shrinks by 0.01 per point. Depth also reduces the seasonal standard deviation by up to half. My World cups continue to use these benefits with a base variation of 0.06.

### Domestic competitive balance

Career league matches, My World league matches and My World projections use the same top-flight adjustment. For an advantage S in rating points, add the rotation effect to Overall relative to the league tier. Apply diminishing returns to the combined advantage once, before temporary form.

* `S = Overall − standard(tier) + rotation / STEP`
* `weight = clamp((completed seasons − 2) / 4, 0, 1)`
* `domestic advantage = S − 0.35 × weight × max(0, S − 9)`
* `base seasonal variation = 0.06 + 0.025 × weight`, retaining the squad depth discount.

Seasons one through three keep their original behaviour. The weight reaches 25% in season four and 100% in season seven. At full weight each additional point above nine contributes 0.65 points. The Bundesliga uses half the weight for this tier adjustment and the change in seasonal variation. Brazilian Série A keeps its existing domestic rule below. Lower divisions and cup calculations keep their previous behaviour.

Next, compare the two highest effective strengths in the current division, using `Overall + edge / STEP` after the tier adjustment. Reduce the leader's effective advantage by `0.40 × weight × max(0, gap − 6)` rating points. Use the full turnover weight here, including in Germany. A ten-point lead becomes 8.4 points in season seven. A tie, a gap of six or less, or an incomplete roster leaves the field unchanged. This comparison excludes Brazilian Série A, lower divisions and cups. It takes place before temporary form, so a short run of results cannot trigger the reduction.

The adjustment consumes no extra random draws and leaves the preseason assessment and permanent ratings intact. Results still affect future development. In an existing save the completed-season counter determines the weight for future simulations. Imported and manually entered scores stand.

### Bundesliga squad rotation

In German top-flight league fixtures and forecasts, a club can also support rotation through current squad quality and resources. Take the lower of Overall and Resources plus two. From 73 to 80 this measure progressively unlocks up to 30% of the full rotation benefit, using the same squad turnover schedule. A club keeps whichever benefit is larger. The two do not stack. Reputation still governs the reduction in seasonal variation.

The Bundesliga keeps the full 0.18 rotation benefit above 89 Overall before the domestic adjustment. The first three seasons remain unchanged. The formula uses no club IDs or title quotas and leaves cup ratings, other divisions and stored attributes alone. League results still feed future club development.

### Brazilian title competition

For Série A league matches and forecasts, each point of Overall through 74 carries full weight. Each point from 74 to 80 carries 60% and each additional point carries 30%. The maximum depth benefit is 0.04 on the log scale. Seasonal variation is 0.06, falling to 0.045 as Reputation rises from 85 to 97. Domestic cups, continental matches and lower divisions retain their normal strength calculations. The league adjustment leaves stored attributes intact. Results and the reduced reward for repeat championships feed into future development.

### Long-term top-flight membership

Career and My World use the same rule for every top division. The club keeps its progress when a player leaves. The calculation reads only completed tables from the save. It never rewrites previous results or assumes that a new club has already spent years in the top flight.

* In the preceding 12 seasons, each top-flight appearance adds one year of credit. Each season outside the division halves the remaining credit. The tenure factor starts at zero through three years of credit and rises linearly to one at 12. A club can first benefit at the end of its fifth consecutive season.
* Average the fraction of opponents finishing above the club over the previous five seasons, counting missing seasons as last place. Call this average r. Overall and Resources receive full weight through 0.58 and taper linearly to zero at 0.80.
* Reputation also gets full weight through 0.58. Below that standard, use the square root of the share of opponents beaten relative to the 42% benchmark, `sqrt(clamp((1 − r) / 0.42, 0, 1))`. Consistent 16th places in a 20-team league carry about 71% of the available reputation credit and only 5% of the recruitment and resource credit. A club with high Reputation can still lose ground after years near relegation.
* For each attribute, multiply tenure by its results weight and by `clamp(1 + s, 0.5, 1.25)`, using the surprise measure defined above. Lower divisions and relegated teams receive no new credit that summer. Ordinary changes to Overall, Resources and Reputation still apply.
* After ordinary development, use this multiplier to close part of each positive gap to a league-relative target. Overall closes 24% of the gap to the smaller of L + 5 and 74, Resources 38% to two points above that target, and Reputation 18% to L − 2. Before multiplication, limit the extra amounts to 1.5, 3 and 3 respectively. The existing annual growth limits still apply. Clubs above a target keep their normal progression.

### Recruitment after survival

A club must finish below its predicted position, stay up and have more Resources than its opening Overall. A club already improving that summer gets no extra boost. The draw uses the save seed, club and completed season count, so a reload repeats the result without affecting other draws.

* In Brazilian Série A, teams finishing 15th or 16th can recover up to 1.5 Overall. The chance is at most 35%. One poor season in the previous four halves it and two remove it.
* In England, only the first summer is eligible. The club must start at least 1.5 Overall below its preseason estimate, have at least 95 Reputation and 78 Resources, and survive in the bottom half. The chance is at most 70%, with a gain up to 3 Overall. This leaves the opening Premier League fixtures, title rules and ongoing match model unchanged.

Both chances scale with Reputation from 70 to 95 and the opening surplus of Resources over Overall from 0 to 4. The boost covers at most 65% of the gap between opening Resources and the post-season Overall after the ordinary cushion.

## Controlled trajectories

Each triplet gives Overall / Reputation / Resources. These reference paths use the base evolution formula without top-flight history, repeat title adjustments or recruitment draws. The two reference runs start exactly at the requested values. The other rows use the packet unless a synthetic starting club is specified. Opponents hold their opening strength. Sport replaces a Série A participant for this exercise. In the packet it starts in Série B.

| Club | Start | 1 | 3 | 5 | 10 | 15 |
| --- | --- | --- | --- | --- | --- | --- |
| Sport (target) | 65/47/58 | 70/52/62 | 76/61/69 | 79/69/74 | 84/85/82 | 86/92/85 |
| Sport | 64/47/58 | 69/52/62 | 76/61/70 | 79/69/74 | 84/85/82 | 86/92/85 |
| Flamengo (target) | 82/99/85 | 79/98/83 | 75/95/79 | 72/90/75 | 68/78/69 | 66/69/66 |
| Flamengo | 83/99/86 | 80/98/84 | 75/95/80 | 72/90/76 | 68/78/69 | 66/69/66 |
| Man City | 84/99/87 | 82/98/85 | 78/95/81 | 76/91/78 | 72/80/73 | 71/72/72 |
| Brighton | 78/33/71 | 78/34/73 | 81/44/76 | 84/54/80 | 89/76/86 | 91/87/89 |
| Bournemouth | 75/33/69 | 80/38/73 | 79/39/73 | 78/39/73 | 77/41/73 | 76/42/73 |
| Celtic | 73/60/69 | 75/65/71 | 78/73/75 | 80/80/78 | 82/90/81 | 82/94/82 |
| Small domestic | 59/15/46 | 63/20/50 | 69/30/58 | 72/40/64 | 75/65/72 | 76/82/75 |
| Small international | 59/15/46 | 63/20/50 | 70/31/58 | 76/44/66 | 88/75/83 | 94/88/91 |

Sport finishes first, third, first, second and first, then wins ten titles. Flamengo and Manchester City finish 16th each season. Brighton finishes fourth, third and second, then wins six of the next nine before winning the last three. Bournemouth wins once then finishes tenth. Celtic wins domestically and exits in the round of 16. Two identical Peruvian clubs win their league. The international variant adds deep Libertadores runs and four titles.

## Reputation comparison

Run `node scripts/club-scenarios.ts` for unrounded trajectories. The reference Sport starts at 47 Reputation. The continental case uses the same domestic finishes as the dominance case and adds Libertadores titles in years 5, 7, 9, 11, 13, 15, 17 and 19 against a field led by an 87 Overall club.

| Sport's league finishes | 5 | 10 | 15 | 20 |
| --- | ---: | ---: | ---: | ---: |
| Second every year, PR #367 | 69.09 | 80.53 | 86.06 | 88.74 |
| Second every year, moderate model before the podium taper | 67.61 | 77.85 | 82.81 | 85.21 |
| Second every year | 67.61 | 75.73 | 79.23 | 81.26 |
| Second, third, fourth on repeat | 63.34 | 70.91 | 74.28 | 77.09 |
| Three titles in five, then tenth | 69.29 | 68.07 | 66.93 | 65.87 |
| Three titles in five, then champions every year | 69.29 | 84.82 | 92.23 | 95.77 |
| Same dominance with continental success | 75.94 | 88.37 | 94.06 | 96.69 |

The taper separates consistent podium finishes from repeat titles. Sport can still reach 86.29 after 50 consecutive second places. The first five years and the domestic dominance path are unchanged from the moderate model.

### Paired replays

Each cell compares PR #367 (`9a9dc33`) with the adjusted engine. Each mode used seeds 7, 42, 107, 211, 517, 811, 1009 and 2017. Both sides started with packet `d977e09260` and the same six-country My World capture. The tables average per-seed measurements for active clubs. My World starts with 336 active clubs and expands to 344. Its 100-season results are offline only.

| Mode | Year | Mean Reputation | Median | 85+ | 95+ | Mean Overall | Mean Resources |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| Career | 20 | 44.17 → 41.06 | 35.66 → 31.51 | 7.94% → 6.96% | 3.65% → 3.29% | 66.73 → 66.73 | 64.65 → 64.51 |
| Career | 50 | 50.77 → 45.67 | 42.06 → 34.05 | 16.03% → 12.59% | 4.11% → 2.42% | 67.02 → 66.99 | 65.15 → 64.87 |
| Career | 100 | 53.37 → 47.67 | 45.58 → 34.91 | 20.50% → 16.36% | 5.32% → 2.94% | 67.04 → 67.01 | 65.32 → 65.00 |
| My World | 20 | 40.28 → 38.72 | 31.31 → 29.98 | 8.58% → 7.27% | 3.02% → 2.80% | 65.15 → 65.13 | 63.65 → 63.58 |
| My World | 50 | 42.56 → 39.95 | 34.94 → 32.56 | 10.14% → 7.99% | 1.42% → 0.65% | 65.12 → 65.14 | 63.88 → 63.74 |
| My World | 100 | 43.22 → 40.39 | 35.65 → 33.16 | 10.97% → 7.99% | 1.20% → 0.87% | 64.89 → 64.95 | 63.92 → 63.76 |

At year 50, the mean for clubs starting at 85+ changed from 81.62 to 79.95 in Career and 77.33 to 75.45 in My World. Clubs starting below 40 and reaching 85+ by that checkpoint became rarer. Their average count per world went from 46.25 to 26.50 in Career and 5.88 to 2.50 in My World. Career still has many top divisions without relegation and more continental opportunities. Its mean across just the six My World countries was 41.28.

Domestic champions per top division over 50 years changed from 8.92 to 9.01 in Career and 10.56 to 10.29 in My World. The most successful club's average title share went from 25.95% to 26.10% and 26.77% to 26.40% respectively. Five-year returns after relegation went from 56.70% to 57.06% and 60.74% to 61.01%. Career had 29 distinct Champions League winners and 25 Libertadores winners on average, up from 28.50 and 24.25.

The existing budget calculation carries a small fraction of Reputation into future seasons. Individual timelines diverge even when overall averages remain close. In 192 paired striker careers across 24 countries, non-loan club options averaged 33.26 → 33.03, loan options 9.43 → 9.36, starter seasons 9.69 → 9.85, rotation seasons 5.08 → 4.93 and peak Overall 81.68 → 81.55. Players stayed or declined whenever possible, otherwise taking the first option. This measures one decision strategy.

## Phase 3.5 domestic balance audit before the final adjustment

Each revision used the same 100 new seeds per mode, starting at 350001 and advancing by 607. Each save ran for 50 seasons. Career used all 36 divisions, continental knockouts and no controlled player. My World used all 15 divisions in the six-country 2026 start pack with automatic results. The pack's SHA-256 was `90bd3f02876401ad87095082e4c860ac01d76151ff689e985155978e7b40016a`. Both revisions used club data version `581366c526`.

Each top division in each save gets equal weight. Leader share counts championships won by that league's most successful club across 50 seasons. The streak column measures how often a league had at least 20 consecutive titles by one club. My World counts the Apertura and Clausura separately.

| Mode and revision | Leader share | Different winners | Mean longest run | Streak of 20+ | Complete sweeps |
| --- | ---: | ---: | ---: | ---: | ---: |
| Career, UAT 1e61b27 | 58.60% | 5.29 | 13.11 | 21.75% | 6 of 2,400 |
| Career, Phase 3.5 | 42.19% | 7.39 | 6.39 | 2.38% | 0 of 2,400 |
| My World, UAT 1e61b27 | 50.84% | 7.31 | 9.46 | 11.67% | 0 of 600 |
| My World, Phase 3.5 | 43.60% | 8.41 | 6.45 | 2.67% | 0 of 600 |

The first three seasons matched across all pairs for top-flight standings, champions and world attribute means. Mean leader share fell in 100 Career pairs and 90 My World pairs. The longest remaining runs were 45 championships in Ecuador in Career and 33 in Germany in My World. Germany accounted for 13 of the 16 My World streaks of at least 20. These are sample observations. The simulation has no title limits.

## Final Phase 3.5 adjustment

The second panel compares 26611d9 with the nearest-rival adjustment. It uses 100 fresh seeds per mode (`3950021 + 4001 × i` for i from 0 to 99), the same data files and the same 50-season format as the first panel. Seasons 1–3 matched across all 200 pairs for top-flight tables, trophies and mean club attributes. The final mean of each attribute moved by less than 0.02 in both modes.

| Mode and revision | Leader share | Different winners | Mean longest run | Runs of 20+ | Runs of 30+ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Career, 26611d9 | 42.25% | 7.43 | 6.32 | 63 of 2,400 | 14 |
| Career, final | 41.51% | 7.44 | 5.96 | 36 of 2,400 | 5 |
| My World, 26611d9 | 43.67% | 8.45 | 6.33 | 15 of 600 | 0 |
| My World, final | 42.98% | 8.46 | 6.18 | 11 of 600 | 0 |

Run counts measure league histories with at least one such streak. During the first 25 seasons, the maximum playable Career, saves with any streak of 20+ fell from eight to two. In My World, Bayern won 59.10% of Bundesliga titles compared with 62.68% before. Its streaks of 20+ fell from 12 histories to six, with a longest run of 27.

Ecuador had seven histories with runs of 20+ compared with eight before. Independiente del Valle itself had six compared with four, and its title share rose from 34.10% to 35.56%. In seed 4150071 it won 12 Libertadores titles and the final 44 domestic titles. A 100-seed sample still leaves substantial uncertainty about individual clubs. The adjustment preserves the domestic benefit of sustained international success.

### Player regression check

The original 60 English careers at 26611d9 averaged 77.48 peak Overall for loyal strikers and 74.63 for loyal goalkeepers. With the final adjustment they averaged 77.92 and 74.70. The striker mean exceeded the old 77.5 limit. A paired check over seeds 1–100 found both revisions exceeded that limit (78.41 and 78.72). Goalkeepers averaged 75.02 and 75.10. Loyal strikers averaged 718.73 and 718.56 appearances, and ambitious strikers averaged 601.23 and 609.26.

The regression now checks the same original 60 seeds against their pre-adjustment means with a one-point tolerance. It retains the goalkeeper upper bound, position ordering and requirement that ambitious strikers play fewer than 90% as many games as loyal ones. No player progression parameters changed.

## Original Career balance audit (PR #367)

Eight independent seeds ran all 36 leagues through the regular CPU season, promotion and knockout paths without a managed club. Measurements use the same timelines at each checkpoint. Intervals give the mean of the seed-specific 5th and 95th percentiles.

| Year | Overall mean [p5–p95] | Reputation mean [p5–p95] | Resources mean [p5–p95] | Peak resources |
| --- | --- | --- | --- | --- |
| 0 | 64.01 [53.41–77.77] | 33.23 [9–95] | 58.48 [46.81–77.66] | 90.51 |
| 10 | 66.13 [55.36–81.44] | 39.67 [16.89–89.61] | 63.86 [53.05–79.35] | 94.22 |
| 30 | 66.92 [56.47–82.65] | 47.27 [22.75–92.46] | 64.9 [54.01–80.36] | 91.69 |
| 50 | 67.02 [56.51–82.55] | 50.77 [23.98–94.09] | 65.15 [54.09–80.48] | 92.14 |
| 100 | 67.04 [56.54–82.69] | 53.37 [24.64–95.06] | 65.32 [54.15–80.77] | 92.7 |

| Years | Winners per top flight | Leader share % | Longest streak | New contenders % | Giants down % | Return within 5 years % | Always bottom half % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 4.93 | 39.32 | 6 | 8.18 | 0 | 58.3 | 3.28 |
| 30 | 7.7 | 29.76 | 9 | 15.39 | 1.92 | 57.45 | 0.09 |
| 50 | 8.92 | 25.95 | 9 | 19.11 | 6.01 | 56.7 | 0.02 |
| 100 | 10.77 | 22.27 | 9 | 25.36 | 16.35 | 55.13 | 0 |

Winners and leader share average across top flights and seeds. Streaks are maxima. New contenders began below 40 reputation and finished top three at least three times in five seasons. Decline means a club starting at 85+ reputation lost at least ten Overall at some point. Recovery counts top-flight relegations with a full five-year observation window. The last column measures clubs that never made the top half in any division.

Mean Overall rose 3.03 over 100 years, only 0.12 after year 30. Resources rose 6.84, only 0.42 after year 30. Reputation rose 20.14 as the low initial distribution accumulated simulated history. This is the largest drift to monitor. At year 100, 0.85% had never finished in their division's top quarter. No club remained in the bottom half every year. No final decade had a clean sweep. A finite sample cannot exclude very long dynasties or prolonged irrelevance.

Strong leagues have tier at most 0.6 and weak leagues have tier at least 1.5. The continental columns count distinct winners per timeline.

| Years | Strong Q | Weak Q | Strong leader % | Weak leader % | Champions League winners | Leader % | Libertadores winners | Leader % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 75.07 | 65.3 | 39.25 | 40.88 | 7.13 | 26.39 | 7.63 | 23.61 |
| 30 | 75.54 | 66.34 | 28.42 | 31.38 | 18.63 | 14.22 | 18 | 15.52 |
| 50 | 75.59 | 66.46 | 24.1 | 27.65 | 28.5 | 9.69 | 24.25 | 13.78 |
| 100 | 75.7 | 66.45 | 20.53 | 24.08 | 45.63 | 7.07 | 39.38 | 9.72 |

An earlier calibration produced a 56-season streak. Damping exceptional match advantages and reducing the penalty for routine high finishes improved the field's chances without overriding results.

## Original My World balance audit (PR #367)

Three independent worlds used seeds 7, 42 and 107, all 15 divisions and a captured real 2026 start pack. The six countries have different championship formats. The champions column averages distinct title winners per country, counting both Argentine tournaments. Sizes are JSON characters with 20 seasons of detailed results. Years beyond 50 are offline simulations only.

| Years | Overall | Reputation | Resources | Champions | Total save | Added by evolution and progress |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 64.86 | 38.69 | 63.02 | 5.61 | 741313 | 48307 |
| 30 | 65.17 | 41.26 | 63.77 | 8.67 | 1530202 | 126066 |
| 50 | 65.15 | 42.51 | 63.88 | 10.39 | 1871577 | 203852 |
| 100 | 64.9 | 43.24 | 63.91 | 13.56 | 2724999 | 398245 |

## Award review

Career uses the club's preseason strength relative to the actual Champions League or Libertadores qualifiers when the player wins that competition without winning the league. The player must have made at least three appearances in the winning campaign. The club evolution engine supplies the same comparison before any matches are played. A domestic favourite can still be a continental outsider.

For these winners the existing award weight is `0.95 × (1 − continental contention)²`. The strongest entrant has contention 1. An outsider's bonus shrinks as its Overall catches up with the strongest entrant. Historical Reputation and Resources do not directly enter that comparison. Season records without a preseason field retain the previous estimate.

Domestic winners and trophyless players keep the previous calculation, including evolving Reputation for trophyless players. League and continental doubles bypass club weighting entirely. The player performance, OVR, World Cup, regional visibility and seeded voting rules are unchanged.

### Champions League or Libertadores only

The 92 OVR striker records 31 goals and 14 assists in 29 league appearances plus five goals and two assists in five continental appearances, with 0.8 performance and no World Cup bonus. Each club enters its top division and a fixed test field using the opening order for other qualifiers. The percentages are FIFA Player of the Year / Ballon d’Or. Actual saves use their own qualifiers and opening ratings.

| Club | Before (PR #368) | Continental expectation |
| --- | --- | --- |
| Man City | 83.62 / 72.34 | 87.31 / 78.61 |
| Brighton | 89.38 / 82.20 | 92.29 / 87.34 |
| Bournemouth | 92.56 / 87.82 | 93.11 / 88.79 |
| Celtic | 7.65 / 1.64 | 17.11 / 4.79 |
| Benfica | 36.16 / 20.15 | 49.43 / 31.70 |
| Flamengo | 14.35 / 7.97 | 14.35 / 7.97 |
| Botafogo | 16.20 / 9.50 | 22.33 / 15.14 |
| Sport | 25.92 / 18.87 | 24.90 / 17.78 |

The other three scenarios retain their prior probabilities for identical inputs. For example, the English double remains 99.78% for both awards and the Brazilian double remains 39.37% / 35.10%.

The audit compared both double-winning probabilities directly with the implementation at c53bf95. All 117,936 combinations matched exactly across 702 clubs placed in their countries' top divisions, 24 OVR values (76–99) and seven international circumstances. Repeating the seeded voting across 40 scenarios for Manchester City, Brighton, Bournemouth and Botafogo produced a maximum error of 0.225 percentage points over four million votes. The 84 OVR trophyless case produced zero awards in 360,000 trials across 36 leagues. The tournament replay checked 100 seeds for each of 37 national teams and verified the six Brazil knockout outcomes.

## Persistence and cost

* Career stores a compact per-club row with three attributes, playing style, opening odds, a recent change and the starting squad comparison. Its season counter controls the fading influence of the old squad and odds. A new packet affects new games. Existing careers retain their own ratings, rosters and pending choices when the packet is refreshed. A missing club leaves a vacancy in its simulated division. Migration reserves surviving clubs in fixture order, fills vacancies from the corresponding division first and then uses unassigned clubs from the same country. A player whose own club disappears still gets a comparable replacement.
* Legacy Career saves use the most recent saved squad value where available and reconstruct other clubs from the archived divisions and historical form. Recorded major winners contribute to the initial prestige estimate once. My World preserves levels, existing observations, score overrides and archived results and uses prior winners to fill missing observations. Migration cannot recover unrecorded seasons. The modes share no mutable save state.
* Two local runs of six seeded 15-season Germany careers, taking the stay or decline option where available, measured 13.9–16.2 ms per season on c53bf95 and 14.0–17.6 ms here. Each run discarded a warm-up career. The mean serialized 15-season save grew from about 930,285 to 971,976 characters. The evolution fields and continental winners accounted for about 43,489 characters. Remaining differences include changed season outcomes. These are machine-specific timings, not browser guarantees.
* My World ends after 50 seasons. Tables, movements, progression, winners and trophy records remain accessible. Detailed league, playoff and cup results cover the latest 20 seasons. Older worlds beyond the limit open in review without rewriting the stored archive. Recheck combined storage with a retired Career before extending this limit. Do not mix event shocks with the initial balance benchmarks.
* The Chromium 156 regression (`node e2e/saves.cjs`, sample build, seed 42) finished all 50 seasons for six countries and 15 divisions, then played Career to retirement at age 41. The two JSON values used 1,869,456 and 1,654,595 UTF-16 code units respectively. Including both keys, the saves consumed 3,524,083 of 5,242,880 units (67.22%). The test measures available space before and after by filling the origin until Chromium rejects a write. Other browser quotas, other site data and individual playthroughs can change the result.
* Both modes retry the latest in-memory state without replaying decisions or seasons. Failed writes leave the previous save intact. Until a write succeeds, closing or refreshing the page loses the pending changes.
* The standard prediction engine, Monte Carlo counts, caches and SIM_VERSION are unchanged. All additional season work runs in the game. No external finance feed, random takeover, crisis or golden generation is involved.

## Reproducing the audit

Use Node 22.18 or later. The My World replay accepts a local start JSON as an optional argument. Without it the script runs the generated sample. The real pack is a point-in-time capture, so future snapshots will produce different outcomes. For a direct comparison with PR #366 pass a local copy of its source tree as the argument to the awards script. Without it the script checks double invariance against both extremes of continental contention.

```sh
node scripts/club-scenarios.ts
node scripts/club-evolution.ts
node scripts/club-worlds.ts
node scripts/club-awards.ts
npm run typecheck
npm test
FOOTSIMU_SAMPLE_DATA=1 npm run build
npm run traces:check
```

For the dedicated title checks, run these commands from the repository root. The second command needs the same real start pack across both revisions. A generated sample uses recycled IDs and different starting strengths.

```sh
CHECK_TITLES=1 node scripts/club-evolution.ts
CHECK_TITLES=1 node scripts/club-worlds.ts /path/to/start-pack.json
```

Use `CHECK_TITLES=final` in place of `CHECK_TITLES=1` to replay the second panel of seeds. Each check runs 100 fixed seeds through 50 seasons. Without the flag, both scripts retain their standard 100-season horizons. Career keeps 12 seasons of tables for top-flight establishment. My World counts both Argentine trophies even when a club wins both in the same year.

With the sample production server running and Playwright Chromium installed, run `npm run test:e2e`. The Stuttgart recap test uses seed 3556 to reproduce a sixth-place finish and a 1–0 cup final win against Bayern.
