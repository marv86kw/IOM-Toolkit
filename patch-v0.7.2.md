# One swing, two blocks

- Auto-Tap can break the miner’s target and leave the normal hit for the next block.
- Crosshairs now roll per free block. Several can appear together.
- XP estimates got closer on 8 of 11 setups. Divine fragments came in low on all five level-97 runs.

> The clue was a Rare block with 993 HP left. The miner had just broken a different block, and stamina had only dropped by one.

## Where the second hit went

I slowed down a run on stage 67. The blue mark landed for **5,367**. On the same swing the miner hit the next Rare for **1,482**. That block started at 2,475 HP. The counter read **993**.

![Before · Stage 67 | Blue mark on the first Rare. Stamina 505.](patch-rare-before.webp)
![After · Stage 67 | The next Rare has 993 HP. Stamina 504.](patch-rare-after.webp)

I found the same sequence on stage 78. This time the next block was a Legendary. It had **3,332 HP** left after a 5,443 hit. Five sequences in three recordings showed damage on two blocks. I left one unclear case out.

![Before · Stage 78 | Rare at 2,475 HP. Stamina 504.](patch-legendary-before.webp)
![After · Stage 78 | Legendary at 3,332 HP. Stamina 503.](patch-legendary-after.webp)

![Stage 67 · Half speed | Follow the two Rare blocks on the top row.](patch-rare.mp4)
![Stage 78 · Half speed | The blue tap clears the Rare. The miner hits the Legendary.](patch-legendary.mp4)

## Why 0.8 seconds?

At two swings a second, eight swings take four seconds. I marked every swing where a new crosshair appeared. Across repeated cycles, only five of the eight positions lit up. Four seconds divided by five checks gave me **0.8 seconds**.

Flurry gave me a way to test that idea. I used the first half of each long stretch to place the checks. In the second halves, a stopwatch lined up with **102 of 125** spawn groups. Counting time in attack steps lined up with **125 of 125**. None of the 552 swings outside those checks produced a new group. These are the recordings I used to find the pattern. A fresh run could still break it.

A blue mark waits until the next check. The block can break first. If it survives the tap it can roll again. At normal speed I could follow 33 clean taps away from the miner. Twelve landed one swing later and 21 landed two swings later.

### How often a mark appears

Rainy’s estimate of 2.175% per block roughly every 1.005 seconds gave me a starting point. I also counted how often marks appeared in pairs, triples and fours without assuming a clock. Out of 266 groups, 27 had multiple marks. Their sizes and the number of free blocks put the chance near **2.14% per check**. That’s the estimate I used. The timing evidence is stronger than the last decimal.

## How much closer?

I replayed 15 recorded burns across 11 setups. Every engine got the same 6,144 digs per setup. These are average absolute percentage errors. Each setup counts once.

| Engine | XP | All frags | Divine |
| --- | --- | --- | --- |
| Lobo | 4.71% | 20.88% | 23.72% |
| Lobo + SimenB | 4.71% | 5.58% | 9.35% |
| 0.5.1 | 8.78% | 2.95% | 6.95% |
| 0.6.0–1 | 3.56% | 2.95% | 6.95% |
| 0.6.2 | 2.52% | **1.32%** | **3.99%** |
| **0.7.2** | **1.86%** | 1.43% | 4.24% |

Ten older burns use saved or reconstructed builds. For the other five I kept one level-97 build and changed which abilities ran on Auto. XP error fell from **2.18% to 1.00%** there. Total fragment error rose from 0.34% to 0.70%. Divine error rose from 2.29% to 4.06%.

## The miss I’m still chasing

On the Flurry-only run the model missed XP by less than 1% and came up **7.92% short on Divine**. Waiting for Auto-Tap costs some kills. Across the five setups, the new model earned 2,802 fewer fragments on stages 130 and up per 90,000 banked seconds. Earlier stages made back 1,192. I left the drop values alone.

The new engine keeps fractional cooldowns and uses the active Enrage damage and crit values for each hit. I’m still checking Flurry transitions, the last block of a stage and what happens when the game spends banked seconds.

### Builds and credits

The beta stays on 0.x. The 0.7.0 and 0.7.1 releases changed the interface and still used 0.6.2 combat. **0.7.2** is the first release with the 0.7 engine.

Thanks to lobogrande for the original simulator, SimenB for the fragment bonuses, Adam for the crosshair crit correction and Rainy for the timing work.
