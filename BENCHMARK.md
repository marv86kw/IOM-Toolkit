# Checking the reward model

Use Node 24 or later in the source directory. The example is synthetic. Keep individual exports and results outside the repository.

```sh
npm ci
node --test *.test.js
node study.mjs demo 128
node study.mjs /path/to/field-report.json 8192 900000
```

The last two arguments are digs per window and first seed. Use a multiple of 16 between 32 and 100,000. A larger sample reduces Monte Carlo error. It cannot validate the game mechanics on its own.

## Field reports

Use a local Test data export in the `iom-tools/field-1` format, including the confirmed My Game profile. The game stats JSON alone lacks a build and before/after readings. Use rabbit mode, no manual taps, at least 1,000 banked seconds, unchanged upgrades and a stable build. Start or stop mid-dig. XP comparisons require a constant Arch level. The script rejects duplicate windows and recalculates deltas. Short captures and abbreviated balances may be too coarse for a comparison.

A saved forecast belongs to the release and method that produced it. The benchmark independently replays the profile with the local engine. Compare dates, game versions and profile changes before combining evidence. Multiple spans from one account remain one account.

## How to read the output

| Field | Meaning |
| --- | --- |
| `byReward` | Observed delta, raw and expected yield scaled to the same bank spend. Signed error is 100 × (prediction / observed − 1). Missing and zero denominators have no percentage error. |
| `xpPerFragment` | XP divided by the sum of unlocked fragment types. A shared time multiplier cancels. The mix of blocks, cards, modifiers and rarity can still affect the ratio. |
| `range95` | Middle 95% of at least 100 complete simulated windows of this duration. Includes partial digs at boundaries, excludes the unfinished tail. The ratio uses paired rewards in each window. This describes the model's variability. It excludes display rounding and errors in the rules or profile. |
| `meanUncertainty` | Approximate 95% Student t intervals for the simulated mean rate scaled to this duration, using 16 batches of equal dig count. Omitted when speed-pool effects could couple batches. |
| `xpShare` | Expected XP contribution by block family and tier for this simulated path. |
| `scenarios` | Alternative reward calculations over the same broken blocks. These have no effect on the public search, planner or saved data. |

For every seed the script checks that averaging reward rolls preserves stage, time, ticks, speed and all block counts. It carries the speed pool between digs. The baseline must also match an independent sum of the reward table over the observed block mix. Speed, stamina, attacks and block selection still use sampled rolls. The stream starts at a fresh dig. It does not reconstruct an exact in-progress board.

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

In Model Lab select **Previous rule · Gleaming XP** for an expected-value replay of the same combat seeds with the old XP bonus. In the benchmark, compare `current` against `priorStacking` for that change. `legacyGleam` tests an additive fragment multiplier in isolation (3.69× at rank 23). `noGleam` removes the fragment bonus. The remaining variants test sensitivity to mod effects and precision.

For replication, compare the same block tier on ordinary and Gleaming stages, with and without an XP icon. Keep cards, allocation and upgrades fixed. Record the actual balance before and after each break. For XP Mod frequency, sample consecutive boards including all boards without an icon. Use separate, untouched before/after windows for long-run checks.
