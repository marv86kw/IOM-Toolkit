# IOM Tools technical changelog

[Open the simulator](https://iom-tools.pages.dev/#optimizer) · [Player patch notes](https://iom-tools.pages.dev/patches/) · [Source credits](NOTICE.txt) · [Block Bonker patch](https://github.com/lobogrande/IoM-Arch-Optimizer-Web/pull/69)

This file tracks changes to simulation rules, input handling, search and reporting. For implementation details, start with [the engine](engine.js), [the screenshot reader](scan.js), [the accuracy checks](accuracy.js) or [the reproducible benchmark](BENCHMARK.md).

## Launch

**IOM Tools and the first beta** · 28 Dec 2026

- Launched IOM Tools with four Archaeology goals, live build search and a comparison against your current allocation. Stage push and XP automatically maximize their scores.
- Adapted lobogrande’s mining rules and incorporated SimenB’s proposed Obelisk and Founder tier bonuses. Added 180 seeded reference digs across six profiles.
- Fixed the Block Bonker issue. The original Pathfinder used its S200 search limit as your record in push simulations. IOM Tools uses your saved highest stage and caps the damage and stamina bonus at S100.
- Corrected Gleaming Floor scaling. A 63% upgrade on a 3× base now gives 4.89×.
- Added My Game, JSON paste, manual edits and upgrade inference. Local screenshot readers recognize miner stats, the block card grid and Digsite counters.
- Added the first upgrade planner, tick-based yields, fragment weights and adjustable simulation counts. Replaced game resource sprites with compact labels.
- Added same-tab Test data, optional before-and-after samples, feedback, contributor credits and a review dashboard for comparing forecasts with player observations.

## v0.1.0

**Ascension and Obelisk rewards** · 29 Dec 2026

- Applied the OB66 minimum to Ascension I and II, including older saves.
- Added claim controls for the OB38 fragment multiplier and OB66 Loot Mod Chance. Players can exclude unclaimed rewards.

## v0.1.1

**Import review** · 29 Dec 2026

- Split the import wizard into stat review, upgrade calculation and confirmation.
- Showed counts for inferred, confirmed and unresolved upgrades. Unmatched readings stay visible for correction.

## v0.1.2

**Diggy Diggy Hole** · 29 Dec 2026

- Added the spell unlock, level and potency rank. The passive fragment bonus multiplies the other bonuses once.
- Preserved these inputs across game export refreshes, backups and test samples.

## v0.1.3

**Missing inputs and ratings** · 29 Dec 2026

- Moved My Game ahead of Archaeology and Planner. Import my stats opens the wizard directly.
- Brought missing bonuses and unread values into Manual fill. Added optional ratings for inferred upgrades.

## v0.2.0

**Fewer manual checks** · 29 Dec 2026

- Combined account bonuses and upgrade inference. Each confirmed answer narrows the remaining choices.
- Added optional Upgrades and Digsite screenshots, comparisons with saved values and a separate opt-in to share checked corrections.
- Used Highest Stage from miner stats as the record for comparisons with simulated results.

## v0.3.0

**Farm and push planning** · 29 Dec 2026

- Combined stage push and fragment efficiency builds in a one-to-five-level plan. Each build has its own confidence setting, initially 85%.
- Tracked ticks, XP, upgrade purchases, fragment balances and new stat points across switches.
- Made suggested levels directly selectable and added Input value for manual entry. Moved the speed pool to a numeric field.

## v0.4.0

**Adaptive switching and steadier comparisons** · 29 Dec 2026

- Replaced the 20% push limit and four-purchase cap with decisions based on simulated gains, balances and unlocks. Plans recalculate after relevant changes.
- Added clipboard screenshots, unsaved edit prompts and remembered sections and scroll positions. Tightened the Diggy toggle and clarified game and tool versions.
- Filtered upgrade and card choices by progression. Standardized Archaeology labels on Stage.
- Made searches repeatable by default, averaged reward-only rolls and added fresh paired checks for up to two alternatives.

## v0.4.1

**Stage odds and tick budgets** · 29 Dec 2026

- Separated the most common finish, the highest stage reached in at least 10% of digs and the sample peak with its hit count.
- Added estimated ticks for a 50%, 80% or 90% chance of reaching a stage at least once. The table shows a hit count when fewer than five digs reach a stage.
- Linked the selected build to its allocation and stats. Added the same stage summary to the planner baseline.

## v0.4.2

**Changelog and model guide** · 29 Dec 2026

- Added this release history to the site and GitHub, with links to individual versions.
- Expanded Model & credits with the dig sequence, build search, recommendation checks, stage odds and planner decisions.
- Rewrote the repository overview for players and contributors. Simulation results are unchanged.

## v0.5.0

**Compare your Digsite results** · 29 Dec 2026

- Added a before-and-after comparison below Find best build. Choose the build you used, then upload or paste two Digsite screenshots. You can return to the readings in the same tab.
- Compare predicted XP and each fragment gain with the amount you earned over the banked seconds spent. Rounded readings are marked. A saved build without a search gets a fresh replay.
- Choose whether to share the reviewed numbers and build settings with Model Lab. Images stay on your device and public credit is optional.

## v0.5.1

**Simulation accuracy by reward** · 29 Dec 2026

- Model Lab now compares predicted and actual XP and fragment gains for each test window, with signed errors, sample counts and daily trends.
- Sharing a comparison now includes the prediction shown, simulation count and release in the review preview. Saved predictions and current replays are reported separately.
- Test data reports can be reopened locally without affecting community results. The simulation rules are unchanged.

## v0.6.0

**Upgrade screenshots and reward checks** · 29 Dec 2026

- The import wizard reads Arch level and Highest Stage from miner stats. You can still edit both. The wizard handles percentage rounding near a display boundary and lets you adjust Hestia during the fragment check.
- Merge overlapping upgrade rows across batches, flag rank conflicts, and distinguish visible MAX buttons from hidden ranks that still require confirmation.
- New replays average reward-only rolls on fixed combat seeds, using the same approach as search. Saved predictions remain unchanged. Model Lab can switch to raw rolls for comparison.
- Added WebAuthn verification and isolated personal replay reports from the community sample queue and aggregate counts. Combined results use sums across windows.
- Model Lab separates XP per fragment from timing differences, shows the effect of abbreviated counters and estimates individual block readouts with full-precision multipliers.
- Removed Gleaming from the XP calculation in sampled and expected rewards. The 16-block stage 70 check permits about 7K–9K XP. Summing displayed rewards gives 7.96K, versus 40.34K under the previous rule. XP Mod still applies.
- Compare the previous Gleaming XP calculation in Model Lab or run the offline benchmark. Previous forecasts remain intact.
- Improved recognition of compressed 8s and 9s in miner stats and Digsite counters. The Upgrades reader cross-checks conflicting ranks across contrast settings.

## v0.6.1

**Stage 42 stat caps** · 30 Dec 2026

- Upgrade 45 now raises all unlocked stat caps by five before the first Ascension as well as after it. The optimizer and planner use the same limits as My Game.
- Added the purchase checkbox beside Stat points. It updates the existing upgrade rank, so the XP bonus applies once.
- The import wizard checks point limits against highest stage and Ascension. A build above the base caps can identify the upgrade even when the game hides maxed rows.

## v0.6.2

**Crosshairs, ability cooldowns and player comparisons** · 30 Dec 2026

- Thanks to Adam for flagging the combat issues. Regular and gold auto-taps use the miner’s critical roll, with the gold multiplier applied once. A separate seeded draw selects an intact block. Uniform targeting and the 3.5-second opportunity interval remain assumptions.
- Carry cooldown timers across consecutive digs in each build simulation. Active charges and durations remain dig-local. Refresh planner baselines and keep the v0.6.1 engine for controlled Model Lab comparisons.
- Add a post-search Digsite check with screenshot examples, original forecasts, XP and fragment totals, individual rarities and an estimated 85% range. Raw reward rolls and partial digs inform the range. Sharing readings remains optional.
- Detect embedded game windows from the image itself. Add local crop controls for ambiguous frames and manual entry for unreadable Digsite screenshots.
- Read the right pane on split-screen desktop captures. Anchor the Archaeology heading separately from the grid. Leave uncertain stat digits for review.
- Keep corrected grades in the draft through review and save. Separate the Archaeology count from Total Infernal Cards and read the latter from the Infernals header or an explicit game export field.
- Respect the Founder checkbox during import and preserve legacy tier values. Add screenshot help for Mythic chests and Total Infernal Cards. Remind players to show unowned and completed cards before scanning.
- Add an illustrated Speed Mod Pool hint. Explain why a recorded stage can exceed the sample peak or the planner’s projected range.

## v0.7.0

**Dino quests, idol planning and My Game** · 31 Dec 2026

- Compare a stat split with candidates for Dino XP per 1,000 attack ticks and stages cleared per dig. Estimate rank and idol completion times from quest progress, income, owned levels and fragment balances.
- Add an optional full-board counter after each dig. Keep the v0.6.2 combat rules and verify that both reward modes return the same results with and without the observer.
- Rank builds by a weighted mix of Archaeology XP and fragments. Show both changes and include the current record in the stage breakdown even when it exceeds the sample peak.
- Start new profiles in the import wizard. Open saved profiles on stat points and unfinished upgrades. Keep draft readings through review and improve recognition of partial inputs.
- Check maximum stamina before attaching a saved build to a Digsite pair. Flag overlapping captures and avoid counting shared time twice in the local Test data report.

## v0.7.1

**Dino Quest in the optimizer** · 31 Dec 2026

- Add Dino Quest as the sixth optimizer goal. Reuse My Game, the search controls, stat bars, copy and undo. Move optional rank and idol fields below the results.
- Group identical stat splits in both build and finish estimates. Show quest XP per 1,000 ticks, stages cleared per dig and ticks per dig together.
- Replace planning instructions with field labels, an XP balance and a shortcut to the first missing idol level. Read existing saved plans and mark inferred idol slots for review.
- Tag new feedback from the Dino goal as Dino. Keep existing submissions, privacy settings, search and combat rules unchanged.
- Preserve entered progress when the imported Dino rank stays the same. Let players cancel a search even with an incomplete form.
- Shorten My Game and feedback prompts. Rename the two-screenshot comparison to Compare with a run.

## v0.7.2

**One swing, two blocks** · 31 Dec 2026

- Move the optimizer to the 0.7 combat model. Carry attack time across swings and check each free block at 0.8-second intervals. Use an estimated 2.138% chance per block per check.
- Resolve queued Auto-Taps before the normal hit. Keep the hit on the same stage when the marked target breaks. Let a surviving block roll again.
- Keep fractional ability cooldowns, apply Enrage to individual hits and account for the shorter and longer swing intervals around Flurry. Leave block rewards and stage layouts unchanged.
- Freeze the v0.6.2 engine for replays. Compare six models on 15 burns across 11 setups and separately on five level-97 burns in Model Lab. Add a downloadable study, before-and-after frames and two slow-motion clips.
- Mean absolute percentage error on the five level-97 burns fell from 2.18% to 1.00% for XP. It rose from 0.34% to 0.70% for total fragments and from 2.29% to 4.06% for Divine.

## v0.7.3

**Import hidden upgrades** · 1 Jan 2027

- Apply confirmed hidden ranks before checking Miner Stats. A complete list fills unlocked upgrades at their current caps, including Gem Stamina, Gem Exp and Gem Loot.
- Support top-only captures through the first fragment row and a visible-only option for partial lists. Withhold suggestions for conflicting, skipped or unread rows and detected gaps.
- Restore the previous ranks when the build changes or the hidden ranks contradict Miner Stats. Keep the scanned levels for review.
- Add five importer regression tests. Simulation rules remain at v0.7.2.

## v0.7.4

**Level up during a burn** · 1 Jan 2027

- Accept Digsite shots across one or more Arch levels. Estimate XP across completed bars and keep usable fragment readings when XP is missing.
- Use the starting build. Keep burns with mid-run build changes out of sim comparisons. No engine changes.

## v0.8.0

**Happy New Years** · 1 Jan 2027

- Add time to active Flurry and strikes to active Quake on refresh. Carry unused Enrage, Flurry and Quake counters, cooldowns and the crosshair clock through consecutive digs of the same build.
- Advance the crosshair clock on attacks. Check each free block at 2.2% every 1.0, 0.9 or 0.8 seconds in A0, A1 or A2. Resolve waiting Auto-Taps before rerolls and fire the targeted Auto-Tap on the same swing. Roll Gold and Auto-Tap in whole percent steps.
- Use the tested chance rules in [the engine](engine.js). Floor the final XP Mod chance to whole percent steps while preserving the displayed rate and full multipliers. The XP threshold is a working model. Keep the ordinary Divine chance of 1/30 on stages 100–148.
- Keep full reward precision. Scale unrounded armor before rounding once, apply the stage 300 step once and allow zero damage. Round exact stat halves upward from OB26. Count the next stage when the final swing clears a board, with Dino still counting completed boards.
- Multiply Infernal Divine I damage separately. Apply the Ascension Bundle to Loot Mod gain at ×1.10 and remove its Gold chance bonus. Support Arcana and Black Hole 29 when calculating Infernal bonuses. An imported multiplier takes precedence.
- Allow Infernal Mythic I and Divine II to grant Gleaming in A1. In A0 use ordinary boards at stages 74 and 99 and remove the Geoduck cap. Align screenshot checks and import inference.
- Preserve v0.7.2 combat for comparison with the new engine. Publish [the Model Report](https://iom-tools.pages.dev/model-study) with six burn results, broader benchmark results and replay instructions. Retain the [previous report](https://iom-tools.pages.dev/model-study-072).
- Group public credits by contribution. Owners can review a submission and approve a requested credit together. Earlier requests stay visible for review. Reopening or excluding an entry removes its credit.
