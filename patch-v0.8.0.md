# Flurry and Quake stack

- Refreshing Flurry adds time. Refreshing Quake adds strikes. Unused ability counters carry into the next dig.
- Crosshairs roll on each free block at your Ascension’s speed. A blue mark on your target can fire on the same swing.
- Clearing a stage with your last point of stamina now counts as reaching the next stage.

> A player refreshed Quake with about 15 strikes left and saw the counter jump past 30. Flurry kept its remaining time too. Those extra attacks can decide whether a late Divine block breaks before stamina runs out.

## Six burns on one level-97 build

We compared the previous engine and this release against the same six burns. Five ability setups were used, with Flurry alone repeated. Each burn counts once. The table shows the average absolute percentage error, so lower is better.

| Metric | v0.7.2 | v0.8.0 |
| --- | ---: | ---: |
| Divine | 3.50% | 2.55% |
| All fragments | 0.64% | 0.44% |
| XP | 1.06% | 1.04% |

The previous site version, v0.7.4, ran the v0.7.2 engine. **Divine improved on five of the six burns.** The two Flurry-only burns still landed on opposite sides of the prediction.

Across the wider 15-window study, Divine and total fragments also improved. XP error rose from 1.86% to 1.97%. The Model Report shows the results by dataset.

## What changes on your build

A0 keeps the full Geoduck bonus. In A1, Infernal Mythic I and Divine II can grant Gleaming. The Ascension Bundle multiplies Loot Mod gain by 1.10. If you enter Infernal bonuses manually, My Game now includes Arcana and Black Hole 29.

### Why the stats panel still shows decimals

The simulator keeps your displayed stats. For XP Mod it uses the whole part of the final percentage when it rolls. A displayed 11.35% gives an 11% roll in this model. The six burns helped choose this rule, so other builds are the next check.
