# Gleaming rewards and easier imports

- Gleaming stages now boost fragments only in the sim. Blocks with XP Mod still give extra XP.
- Add several upgrade screenshots at once. The wizard counts overlapping rows once and flags conflicting ranks.
- My Game fills in your level and highest stage from Miner Stats. You can still edit both.

> Our XP estimates looked high, so we checked all 16 blocks on a Gleaming stage. The old rule gave us 40K XP. The game gave us about 8K.

## What changed on a Gleaming stage?

We compared two Tier 3 Epic blocks with the same card. Neither had an XP Mod or a Loot Mod. Both showed **157 XP**. The fragment reward rose from **0.892 to 4.521** on the Gleaming stage.

![Stage 69 · Normal | 157 XP · 0.892 fragments](patch-ordinary.webp)
![Stage 70 · Gleaming | 157 XP · 4.521 fragments](patch-gleaming.webp)

The XP counter went from 146K to 154K while we cleared stage 70. We added up the rewards on those same blocks using both rules.

| Stage 70 | XP |
| --- | ---: |
| Previous rule | 40.34K |
| Revised rule | 7.96K |
| In-game counter | ≈ 8K |

### Watch the XP counter change

These frames come from game v2.2.66. The counter moves in steps of 1K, so the actual gain falls between roughly 7K and 9K.

![00:24.57 · Start of stage 70 | 146K on the XP counter](patch-enter.webp)
![00:36.75 · Start of stage 71 | 154K on the XP counter](patch-exit.webp)

![Stage 70 · 00:32.16 | White sparkles mark the Gleaming stage. The gold XP icon marks the block with XP Mod.](patch-digsite.webp)

One Legendary block makes the problem easy to see. It had XP Mod and showed 4,027 XP. The counter rose from 148K to 152K when it broke. The old rule would have paid 20.4K for that block alone.

![00:32.16 · Legendary with XP Mod | 148K before the break](patch-legend.webp)
![00:32.32 · Next block intact | 152K after the break](patch-break.webp)

### Check the math for all 16 blocks

At upgrade rank 23, the fragment multiplier on this build is **3 × (1 + 23 × 0.03) = 5.07×**. Dividing 4.521 by 0.892 gives 5.068×, consistent with the rounded display. We kept that multiplier for fragments.

| Block | Count | XP each |
| --- | ---: | ---: |
| T3 Rare | 2 | 55.080 |
| T3 Dirt + XP Mod | 2 | 57.541 |
| T3 Legendary | 3 | 550 |
| T3 Epic | 3 | 157 |
| T3 Common | 2 | 23.606 |
| T1 Divine | 1 | 349 |
| T3 Legendary + XP Mod | 1 | 4,027 |
| T3 Dirt | 1 | 7.869 |
| T3 Mythic | 1 | 1,180 |

The panels add up to 7,957.323 XP. Multiplying by 5.07 gives the old prediction of 40,343.628 XP. We kept the decimals so you can check the arithmetic. The game rounds the panel values.

This board helped us pin down what Gleaming multiplies. We still need more digs to check how often XP Mod appears and how closely the sim matches other builds.

## Import a full upgrade list

You could already select several images, but the old button gave no hint. Add up to 16 screenshots at a time, then tap Add more. It's fine to catch the same row in two shots.

![Before · v0.5.1 | The upload option was easy to miss.](patch-before.png)
![After · v0.6.0 | The wizard explains how overlap works.](patch-after.png)

If we see the green Maxed button, we fill in the top rank. If you hide maxed upgrades, we suggest ranks that fit your stats and ask you to confirm them. You can also adjust Hestia during the fragment check.

### What changed in the reader and replay

The reader checks conflicting ranks at different contrast levels and handles compressed 8s and 9s more reliably. Near a rounding boundary, it considers the range the game could have displayed.

Replays now average the rolls that affect rewards alone. Combat still varies from dig to dig. We keep your original prediction and check XP per fragment so a rounded timer has less influence on the comparison.

## Help check a different build

After a search, choose the build you used and compare two Digsite screenshots from the same level. Leave your allocation and upgrades unchanged between shots. You can review the numbers before deciding whether to share them.
