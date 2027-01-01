# Happy New Years

- We got closer on five of six level 97 burns. Average Divine fragment error fell from 3.50% to 2.55%.
- A Flurry refresh adds time. A Quake refresh adds strikes. You keep what's left when the next dig starts.
- Crosshairs now follow your Ascension's clock. A blue mark on your target can fire on the same swing.
- The Thank you page now groups contributors by what they helped with. Select a name to see what they did.

> Say you've got ten Enrage hits left and enough stamina for five. The old sim threw away the other five. Now you take them into the next dig.

## The hidden 0.8 second clock

The first burn with each of five ability setups paid more Divine fragments than we predicted. A small miss kept adding up. We went back to the recordings to see what carried over between swings, drops and digs.

At Ascension 2 the miner swung twice a second. New crosshairs appeared in only five positions in an eight-swing cycle. Eight swings took four seconds. Five checks in four seconds gave us **0.8 seconds per check**.

Flurry gave us a way to test it. On a fresh recording, we used the first two minutes to set the clock. Then we predicted when new marks could appear over the next 278 swings. Counting attack time caught all 23 groups. A stopwatch caught 18 and missed every group during Flurry.

![Ascension 2 | Start the clock at zero. Swings 2, 4, 5, 7 and 8 check the board.](patch-attack-clock.png)

The previous sim used 0.8 seconds everywhere. At two swings a second for 36 seconds, the new sim checks the board 36 times at A0, 40 at A1 and 45 at A2. Each eligible block gets its own 2.2% roll, up from our first estimate of 2.138%. One check can leave several marks or none.

### How we checked A0 and A1

We built a separate counter that adds 60 units per second of attack time. It checks the board at 60, 54 or 48 units and carries the remainder forward. Both counters agreed on every swing across 576 simulated digs.

| Ascension | Interval | Checks | Old clock |
| --- | ---: | ---: | ---: |
| A0 | 1.0 s | 42,420 | 53,025 |
| A1 | 0.9 s | 47,524 | 53,464 |
| A2 | 0.8 s | 52,993 | 52,993 |

On those 190,374 swings, the old clock gave A0 25% too many checks and A1 12.5% too many. Those percentages describe chances to roll. The recordings and all six burns were A2. We still need A0 and A1 footage.

## Two hits for one stamina

Watch the top row on stage 67. A blue mark broke the first Rare. On the same swing the miner hit the next Rare for 1,482, leaving it with 993 HP.

![Before | The first Rare has a blue mark. Stamina is 505.](patch-rare-before.webp)
![After | The next Rare has 993 HP left. Stamina is 504.](patch-rare-after.webp)

We let the miner trigger a waiting Auto-Tap as soon as he reaches the marked block. Across six clips, the sim predicted when 189 of 194 blue marks disappeared within 130 milliseconds. The previous rule matched 180.

## Where the extra fragment came from

On a Gleaming stage 117, four Divine blocks took the counter from 23,203 to 23,304. The first two paid about 4.675 each. Both of the others had Loot Mod.

| Drop | Counter | Gain |
| --- | ---: | ---: |
| First | 23,208 | 5 |
| Second | 23,212 | 4 |
| Third | 23,258 | 46 |
| Fourth | 23,304 | 46 |

Round each drop on its own and you get 102. Keep the fractions and you get about 101.26. The counter went up by **101**. The sim now keeps the decimals through the reward calculation.

### Why 11.35% can roll like 11%

If you roll a whole number from 1 to 100, only 11 results pass a cutoff of 11.35. We held the broken blocks fixed and changed only the XP Mod roll.

| XP Mod chance | Average XP error |
| --- | ---: |
| 11.35% | 1.71% |
| 11.3% | 1.52% |
| 11% | 1.04% |

Neither fragment total moved. We kept the displayed 11.35% and used 11% for the roll.

We also tried rounding down and rounding to the nearest step for nine chances. The 512 combinations produced 64 distinct sets of rates on this build. We held Gold and Auto-Tap fixed and tested whole percentages for XP Mod separately.

| Step | Round down | Nearest |
| --- | --- | --- |
| 1% | XP Mod, Gleaming, Auto-Tap, Gold | Instacharge |
| 0.1% | Crit, Ultra Crit, Speed Mod | Super Crit, Loot Mod, Stamina Mod |

These are our current estimates. At 11.35%, both whole-percent rules give 11%. A build showing 11.70% would let us test 11% against 12% by counting XP Mod icons.

## What the Ability Fairy showed us

We refreshed Quake with about 15 strikes left. The counter jumped past 30. Flurry stacked too. One recording showed 11 seconds left on a ten-second cast.

The miner starts a new dig with fresh stamina and keeps unused Enrage hits, Flurry time and Quake strikes. Cooldowns carry over too. You only get Flurry's stamina refill when it casts.

### What if a refresh replaced the remaining buff?

Replacing Quake strikes raised Divine error from 2.55% to 3.04%. Replacing Flurry time raised it to 2.73%. We changed one rule at a time on the same six burns.

We also tracked Flurry's cooldown across seven dig resets. Continuing the timer predicted the next display exactly six times. The seventh was one second off.

## The hit that saved a swing

At A2, stage 149 has 24 Divine III blocks. One Enraged Super hit showed **25,739** damage. The old sim predicted 25,730. Scaling 816.75 armor by 1.5 and rounding once gives 1,225. Subtract 973 penetration and 252 armor remains. That gives the exact hit we saw.

Now take a fresh Divine III with 225,000 HP. Give it three Ultras and one Super without Enrage, taps or Quake. Both level 96 builds need a fifth hit. At level 97, the four hits add up to **225,352**.

![Same cards and penetration | One less Strength leaves 8,057 HP. One less Divinity leaves 3,196 HP. The level 97 build clears by 352.](patch-divine-threshold.png)

That example is a calculation. The extra stat point saves the swing under either armor rule. We found an even tighter margin on a Legendary IV before stage 149. One Ultra dealt 84,329 against 84,240 HP, just 89 over.

Clear the last block with your last point of stamina and the sim now counts stage 150 as reached. You'll need another swing to earn anything from the mixed board there.

### Did armor explain the improvement?

We replayed 61,440 digs with only the old armor calculation restored. Divine error was 2.536% with the old rule and 2.550% with the correction. We kept the correction because it reproduced the recorded hit. It made almost no difference to the six-burn average.

### Why we kept 1 in 30

We counted 141 Divine blocks in 4,176 slots on 174 ordinary boards between stages 100 and 148. That's 3.38%. Both 1 in 30 and 1 in 29 fit. Switching to 1 in 29 cut Divine error to 2.03% on these burns, but we couldn't find a mechanic behind it.

## How close did we get?

We ran 61,440 digs per engine across five ability setups on one level 97 A2 build. We tested Flurry alone twice. Each burn counts once in the mean absolute percentage error below. The previous site release used the v0.7.2 engine.

| Error | v0.7.2 | v0.8.0 |
| --- | ---: | ---: |
| Divine | 3.50% | 2.55% |
| All fragments | 0.64% | 0.44% |
| XP | 1.06% | 1.04% |

The six burns paid 41,032 Divine fragments. Our forecast rose from 39,695 to 40,244. We're still **788 short**. The two Flurry-only forecasts missed in opposite directions, 6.88% low and 1.88% high.

We used these burns to choose the rules. In the wider study of 15 windows across 11 setups, Divine error fell from 4.24% to 4.14% and total fragment error fell from 1.43% to 1.36%. XP error rose from 1.86% to 1.97%.

### What we're testing next

In that wider study, we predicted 3.65% too much Divine at level 96 and 2.58% too little at level 97 when we added up payouts at each level. We reconstructed some earlier builds, and five burns appear in both studies.

Next we're testing higher damage and more stamina. We want to count how many Divine blocks appear, how many break and how many survive the final swing.

### Other changes for your build

A0 gets the full Geoduck bonus and ordinary boards at 74 and 99. In A1, Infernal Mythic I and Divine II can grant Gleaming.

The Ascension Bundle multiplies Loot Mod gain by 1.10. Infernal Divine I has its own damage multiplier. My Game includes Arcana and Black Hole 29 for manual Infernal inputs.

Armor can reduce damage to zero. From Obelisk 26, exact halves round up for whole stats. Stage 300 applies its HP and armor step once.
