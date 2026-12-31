# Dino and idols

Players asked how long a stat split would take to finish Dino and all idols, and whether shorter digs could earn more quest XP. Digs reset when stamina runs out. The two searches compare natural dig lengths across stat splits.

## Try it

1. Open the optimizer and choose **Dino XP & idol times**.
2. Enter a legal stat split. **Simulate my split only** measures it directly. **Find best Dino build** also searches for quest XP per 1,000 attack ticks and for mean stages cleared per dig.
3. Enter the Dino quest rank, current XP within that rank and hourly income. Select the unit shown on your income sheet. Check **D10 T2** for rank 11. Enter an exact next rank XP total if available. An active Polychrome Buns bonus cuts the base rank 11 target of 330,270 XP to an estimated 317,059. The rounded display of 317k is consistent with that estimate. Select the rank whose idol caps you want to reach.
4. Paste a game export under **Import idol counts** or fill the owned levels by rarity. Check counts and spendable balances. Blank levels leave the relevant budget pending. A zero means none owned.
5. Select each result to compare the XP rate, fragment mix, wait for each rank and the resource that sets your finish time. Changing the income, rank or inventory updates the times without rerunning combat. Changing stats or sample size requires a new run.

The planner keeps the miner's combat bonuses fixed. Editing the inventory changes the budget. For new bonuses, update the build in My Game first. With a personal build, **Save Dino inputs** restores a separate scenario in the same browser. It keeps your split, income, quest, idol and balance inputs while your imported progress matches. It skips the pasted JSON. Example changes stay in memory. The standard game import and backup retain an optional array of idol counts locally. Community samples keep their original fields.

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
