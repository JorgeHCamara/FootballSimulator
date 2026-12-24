# Career continental competitions

## Competition rules

Career draws qualifiers from the previous season's archived standings. Year one has no continental results. In Brazil, positions 1–7 earn Libertadores places and 8–13 earn Sudamericana places. This yields 37 Libertadores entrants, with five preliminary matches and 27 byes in the existing random draw. Winning a cup gives no extra berth. Other countries retain their allocations.

A completed table carries `continentalFormat: 2`. Without that marker, Career displays the old Brazilian lines (1–5 and 6–11) and honours those places for the next draw. New seasons in a resumed career earn the new allocation. Existing single-game records display as played. My World retains its own rules.

* **Libertadores** — Only the match goal calculation changes. For an absolute Overall difference of `d`, use `min(d, 8) + max(d - 8, 0) / 2` with the original sign. A 20-point advantage plays as 14. Apply recent form separately as before. All rounds remain single matches.
* **Champions League** — Use full strength throughout. From the last 16 through the semifinals reverse the home team and draw a second score from a separate seed for that tie. Sum both scores without away goals. An aggregate draw goes to a 50/50 shootout. The final stays single.
* **Statistics** — Each leg counts for team scoring. Player appearances, goals, assists and clean sheets count separately when the player participates. The second leg records the aggregate decision. Losing a leg and advancing are compatible. The club receives one competition result for development. A player taking part cannot change the bracket through the appearance random stream.

## Phase 3.6 calibration

Career dataset `581366c526`, 100 paired seeds `126500009 + 8293 × i` for i from 0 to 99. The background simulation uses the season loop in [the club audit](../scripts/club-evolution.ts) with a 12-year recent history and no managed club. Each history covers 36 divisions and 50 seasons, giving 49 editions of each cup. This is an offline stress test. The first 24 editions approximate a player career.

| Baseline → with Phase 3.6 | Mean distinct champions | Repeat wins | Leading club share | Histories with a 12-time winner |
| --- | ---: | ---: | ---: | ---: |
| Libertadores, UAT 1e61b27 | 19.11 → 22.06 | 9.81% → 7.19% | 18.53% → 15.37% | 19 → 3 |
| Champions League, UAT 1e61b27 | 20.81 → 18.63 | 6.25% → 7.52% | 14.06% → 15.39% | 2 → 4 |
| Libertadores, domestic balance 856c315 | 20.77 → 23.26 | 9.08% → 6.73% | 18.78% → 15.31% | 21 → 6 |
| Champions League, domestic balance 856c315 | 21.33 → 18.93 | 6.50% → 8.13% | 13.65% → 15.80% | 0 → 5 |

Repeat wins count adjacent editions with the same champion. Leading club share averages the largest share within each history. The final column counts histories where any club won at least 12 editions, including nonconsecutive wins. Results on 856c315 are a separate integration check for PR #379.

The Libertadores became more open. Winners below 80 Overall rose from 23.51% to 29.39% on UAT. Brazilian winners rose from 28.37% to 30.24%. In Europe an extra game favours stronger clubs. The five largest leagues won 81.80% of Champions League editions, up from 79.22%. Over just the first 24 editions, mean distinct winners changed from 13.08 to 14.45 in South America and from 13.92 to 12.81 in Europe.

The Champions League winner averaged 7.83 games, up from 4.82. For a striker at 70% minutes, mean cup appearances rose from 3.96 to 6.44 and goals from 1.92 to 2.91. The share reaching the existing three-appearance threshold rose from 94.00% to 99.92%. These are conditional on playing for the winning club. More fixtures change the statistical inputs to individual awards. The voting formulas and club development coefficients are unchanged.

## Regression checks

Run `node --test src/lib/career/continental.test.ts` for draws, byes, mirrored scores, appearances, clean sheets and old careers. Run `node scripts/club-awards.ts <baseline-checkout>` for equivalent-input double winners. The Career browser suite checks the aggregate presentation at 320px and the Brazilian places in the league picker.
