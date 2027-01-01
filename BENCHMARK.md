# Checking the Archaeology model

The [v0.8.0 Model Report](https://iom-tools.pages.dev/model-study) compares the previous and current simulators. [The previous study](https://iom-tools.pages.dev/model-study-072) preserves the original crosshair observations. [model-benchmark.json](model-benchmark.json) contains aggregate errors. The individual builds, counters and recordings stay private. You can run the same comparison on your own captures.

Use Node 24 or later in the source directory. The example is synthetic. Keep individual exports and results outside the repository.

```sh
npm ci
node --test *.test.js
node study.mjs demo 128
node study.mjs demo --paired
node study.mjs /path/to/field-report.json 8192 900000
node study.mjs /path/to/field-report.json --paired 7
```

Without `--paired`, the last two arguments are digs per window and first seed. Use a multiple of 16 between 32 and 100,000. A larger sample reduces Monte Carlo error. It cannot validate the game mechanics on its own.

## v0.8.0 release checks

- [x] Repeated casts add to the active counter. In-game refreshes showed Flurry and Quake stacking.
- [x] Consecutive digs keep unused hits and Flurry time. The regression starts a dig with exactly five Enrage hits left.
- [x] Exercise each Ascension's crosshair clock, same-swing Auto-Tap, damage, armor and last-stamina clears in [the engine tests](engine-080.test.js).
- [x] Replay both engines on six burns and compare the broader 15-window benchmark. Keep the full tables in Model Lab, including the increase in XP error on the broader set.
- [x] Keep ordinary Divine odds at 1 in 30 on stages 100–148. Keep the XP Mod roll at whole percentage points as a tested assumption.
- [ ] Distinguish XP truncation from nearest rounding on a different build. Check the remaining Divine misses against block counts and damage near stage 149.

## Field reports

Use a local Test data export in the `iom-tools/field-1` format, including the confirmed My Game profile. The game stats JSON alone lacks a build and before/after readings. Use rabbit mode, no manual taps, at least 1,000 banked seconds, unchanged upgrades and a stable build. Start or stop mid-dig. XP comparisons require a constant Arch level or a valid XP rollover with an unchanged build. The script rejects duplicate windows and recalculates deltas. Short captures and abbreviated balances may be too coarse for a comparison.

A saved forecast belongs to the release and method that produced it. The benchmark independently replays the profile with the local engine. Compare dates, game versions and profile changes before combining evidence. Multiple spans from one account remain one account.

## Compare versions on the same burns

Use `--paired` to replay the v0.7.2 engine (also used in v0.7.3 and v0.7.4) and the current engine. Give the same profile, bank spend and Auto settings to both. The export does not record Auto history, so specify it from your notes. Add 1 for Enrage, 2 for Flurry and 4 for Quake. Use 0 for all off. The default of 7 enables every unlocked ability. Keep these settings fixed within each burn.

The last argument can be one number for the report or a comma-separated list in window order. For example, use `--paired 7,0,3,2,1,2` for all, none, Enrage with Flurry, Flurry, Enrage and Flurry again. The regular diagnostic mode and standard field replay assume all unlocked abilities on Auto.

1. For each build, starting speed pool and Auto combination, run six batches of 2,048 digs per engine. Begin the batches at seeds 170000, 850000, 2700000, 4120000, 5800000 and 7260000. Increment by one per dig. Restart the build between batches. Within a batch, carry speed forward and let each engine apply its own timer rules.
2. Average reward-only rolls. Both engines receive the same seeds, though a different combat event can change all later draws. Divide summed rewards by summed simulation seconds across batches. Multiply that rate by the bank spend of each observation.
3. Read `v072` and `live` in the output. Each includes per-window predictions and a `scores` section for Divine (`div`), all unlocked fragments including Divine (`fragments`) and XP (`xp`). A missing or zero observation contributes no percentage. The synthetic demo has predictions only.
4. For each reward, `mape` is the mean of the absolute percentage errors, one vote per eligible window. Lower is better. `pooledBiasPct` is 100 × (sum of predictions / sum of observations − 1). A negative value means the simulator came in low. The two metrics answer different questions. High and low misses can cancel in the pooled result.

The published six burns used one level-97 build with five Auto combinations. Two separate Flurry-only measurements count once each. The speed pool remained positive throughout. The rules were refined with these observations, so the results measure fit on this account. A useful next check freezes the rules first and repeats the test on fresh builds around a damage threshold.

### Earlier comparison groups

The 15-window table in Model Lab uses 11 setups and only the first three seed batches (6,144 digs per engine and setup). Compute the mean absolute percentage error within each setup, then give each setup equal weight. The five-window table uses the five level-97 setups from those 15 windows. Both tables retain the original observations and include the new engine. The six-burn comparison includes those same five windows and another Flurry run. The tables overlap and use different weights and simulation budgets. Compare versions within a table.

## Inspect one engine and isolate reward rules

| Field | Meaning |
| --- | --- |
| `byReward` | Observed delta, raw and expected yield scaled to the same bank spend. Signed error is 100 × (prediction / observed − 1). Missing and zero denominators have no percentage error. |
| `xpPerFragment` | XP divided by the sum of unlocked fragment types. A shared time multiplier cancels. The mix of blocks, cards, modifiers and rarity can still affect the ratio. |
| `range95` | Middle 95% of at least 100 complete simulated windows of this duration. Includes partial digs at boundaries, excludes the unfinished tail. The ratio uses paired rewards in each window. This describes the model's variability. It excludes display rounding and errors in the rules or profile. |
| `meanUncertainty` | Approximate 95% Student t intervals for the simulated mean rate scaled to this duration, using 16 batches of equal dig count. Omitted when speed-pool effects could couple batches. |
| `xpShare` | Expected XP contribution by block family and tier for this simulated path. |
| `scenarios` | Alternative reward calculations over the same broken blocks. These have no effect on the public search, planner or saved data. |

For every seed the script checks that averaging reward rolls preserves stage, time, ticks, speed and all block counts. It carries the speed pool between digs. The baseline must also match an independent sum of the reward table over the observed block mix. Speed, stamina, attacks and block selection still use sampled rolls. The stream starts at a fresh dig. It does not reconstruct an exact in-progress board.

### XP Mod and reward precision

The simulator floors XP Mod chance to whole percentage points. A hypothetical roll from 1 through 100 succeeds on 11 outcomes at 11.35%. That fits an integer roll of the kind reported for crosshairs. The XP roll denominator still needs direct confirmation.

Compare `current` against `xpTenths` (11.3% in the example) and `xpUnrounded` (11.35%). All three use identical blocks and timings. At a 7.48× XP Mod, an 11% chance gives a mean multiplier of 1 + 0.11 × 6.48 = 1.7128. The full 11.35% gives 1.73548. The XP-only change leaves fragments and the number of Divine blocks broken unchanged.

`roundedRewards` applies the previous display-style rounding to gains and block rewards while keeping the current combat path and chances. `fullPrecision` now matches `current`. Use the [full chance table](https://iom-tools.pages.dev/model-study#chances) to check how other rolls are handled. Changes to combat or stamina require rerunning the digs.

## Gleaming stage check

Gleaming multiplies fragment rewards, including Loot Mod. XP Mod works independently. Rank 23 gives a fragment multiplier of 3 × (1 + 23 × 0.03) = 5.07 before additional card effects. A Tier 3 Epic showed 0.892 fragments on a normal stage and 4.521 on a Gleaming stage. Both displayed 157 XP.

In a v2.2.66 recording, stage 70 began at about 24.57 seconds with 146K XP. At 36.75 seconds the next stage showed 154K. One XP Mod Legendary accounted for 4,027 panel XP. The balance rose from 148K to 152K between 32.16 and 32.32 seconds when it broke, before the next block broke. Even with 1K display steps, the previous prediction of about 20.4K for this one block is too high.

| Stage 70 blocks | Count | XP per block from panel values |
| --- | ---: | ---: |
| T3 Rare | 2 | 55.080 |
| T3 Dirt with XP Mod | 2 | 57.541 |
| T3 Legendary | 3 | 550 |
| T3 Epic | 3 | 157 |
| T3 Common | 2 | 23.606 |
| T1 Divine | 1 | 349 |
| T3 Legendary with XP Mod | 1 | 4,027 |
| T3 Dirt | 1 | 7.869 |
| T3 Mythic | 1 | 1,180 |

The reconstructed panel total is 7,957.323 XP. Applying 5.07× to that sum gives about 40.34K. The balance permits approximately 7K to 9K. This tests the reward rule conditional on a known board. It does not determine sub-unit rounding, XP Mod frequency or long-run gains per banked second.

## Comparing rules

In Model Lab select **Current combat · legacy Gleaming XP** for an expected-value replay of the same combat seeds with the old XP bonus. In the benchmark, compare `current` against `priorStacking` for that change. `legacyGleam` tests an additive fragment multiplier in isolation (3.69× at rank 23). `noGleam` removes the fragment bonus.

For replication, compare the same block tier on ordinary and Gleaming stages, with and without an XP icon. Keep cards, allocation and upgrades fixed. Record the actual balance before and after each break. For XP Mod frequency, sample consecutive boards including all boards without an icon. Use separate, untouched before/after windows for long-run checks.
