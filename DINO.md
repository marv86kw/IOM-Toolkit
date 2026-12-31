# Dino and idols

Players asked how long a stat split would take to finish Dino and all idols, and whether shorter digs could earn more quest XP. Digs reset when stamina runs out. The two searches compare natural dig lengths across stat splits.

## Optimizer

Select **Dino Quest** in Archaeology. **Find Dino build** compares the current allocation with the quest and stage candidates. **Test current build** measures only the saved allocation. The six goals share the same My Game profile. The old Dino link selects this goal.

**Quest progress** under the result holds the current rank, XP, next rank cost, target and hourly income. **Idol budget** uses imported levels and fragment balances. Blank idol levels leave costs pending. Editing a plan updates the estimates locally without changing combat stats. **Save plan** stores the fields separately in the browser. Existing plans load when the underlying profile still matches. The pasted export is never saved in the plan.

## How to read the results

- **Dino XP per 1,000 ticks** equals 1,000 times total eligible clears divided by total attack ticks. A stage counts only when all blocks are gone, including when the last hit leaves exactly zero stamina. Dino earns one quest XP for clearing stage 110 and each subsequent stage. A dig ending on stage 111 after clearing 110 earns one point. Clearing both stages earns two.
- **Trial design** starts with common builds and random legal allocations. It tries nearby stat moves around both sets of leaders. Short runs screen candidates. The final 250, 600 or 2,000 digs use fresh, paired seeds for each finalist. Each sequence carries the Speed Mod Pool and cooldowns between digs. The quick run uses the same final seeds. The search samples allocations and can miss a better split.
- **Uncertainty** uses paired residuals of XP and ticks with a 1.96 standard error margin. A gain must exceed the margin and have at least five productive digs. Carryover can correlate digs. This is a rough simulation check and excludes model error.
- **Time** equals required attack ticks divided by ticks per hour. For banked seconds per hour, first multiply the ticks by the simulated seconds per tick for that split. This assumes stable income, upgrades and speed availability. It excludes any existing bank of unused time.
- **Parallel progress** uses the longest wait across the requested rank and fragment types. Each split runs on its own for the whole estimate. A resource with remaining demand and no simulated yield gets no finite deadline. Locked prerequisites, upgrade purchases and future changes in build are outside this estimate.

## Sources and checks

The [pet quest table](https://shminer.miraheze.org/wiki/Pets#Pet_Quest_XP_Requirements) gives the base XP by rank. We treat each row as the cost to reach that rank, apply the entered effective Buns reduction, round to whole XP and subtract current progress once. A screen reading overrides only the next rank's total. The default target cap is 10. The Melting Gibbous tier 2 tribute unlocks 11. Check the last requirement against the live Quest screen.

The [Archaeology idol tables](https://shminer.miraheze.org/wiki/Archaeology#Idols) give the caps and the 999-fragment ceiling per purchase. Each remaining level is budgeted at that ceiling. Lower current prices and future free tokens can reduce the required fragments. Owned levels include tokens, so they alone cannot tell us the current purchase price.

Astraeus and Chione gain 50 cap per step. Aphrodite and Tethys gain 30. The model includes one step for unlocking the quest plus one per rank, consistent with the observed rank 10 caps and the published maxima at rank 11. The Exchange can raise Aphrodite further.

The original 24 slots are followed by paired A1 and A2 slots by rarity, with the final Divine idol last. The later order is inferred from existing Hestia and Hades positions, the rarity tables and sample counts. Check those values in game before relying on the wait. The planner includes all idols through the selected miner's Ascension, even those still gated by another unlock.

## Reproduce

Run `npm test` with dependencies installed. The Dino planner receives a completed-stage count after the dig ends. Tests verify that removing this optional callback recovers the exact v0.6.2 source and that observing a dig leaves every standard result unchanged for both rolled and averaged rewards.
