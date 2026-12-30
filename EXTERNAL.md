# Comparing the two community models

The report uses the Python reference rules from [lobogrande, 7de0f2d](https://github.com/lobogrande/IoM-Arch-Optimizer-Web/tree/7de0f2d99b2e470486a6cfe92e27d50db8572b90) and [SimenB, 59702b1](https://github.com/SimenB/IoM-Arch-Optimizer-Web/tree/59702b1b79f1a485dc7f5d43e57a1bcb934d7160). Both projects use the MIT license in [NOTICE.txt](NOTICE.txt). Each comparison holds the build, starting pool, and random seeds fixed. Each engine runs locally. No account details or results go to those projects.

| Rule | Lobo | Lobo + SimenB |
| --- | --- | --- |
| OB38 | No bonus | ×1.05 fragment gain |
| OB66 | No bonus | +2 percentage points to Loot Mod chance |
| Founder tier 5 and up | No bonus | ×(1 + 0.0075 × tier) fragment gain |
| Diggy passive | Omitted | Omitted |
| Gleaming | XP and fragments, (3 + 0.03 × upgrade rank) × Dirt IV | Same |
| Crosshairs | Only gold rolls a crit | Same |
| Ability timers | Restart each dig | Same |

Expect these two models to predict identical XP, stage and dig duration for paired seeds. Their differences affect fragment rewards only. If the player has none of the three applicable bonuses, fragment results coincide too. The labels identify specific source revisions. A hosted optimizer may now use a different revision, another engine, its own seed policy, or different settings.

## How the replay works

- The upstream Python files for floors, skills, blocks, and combat are identical at these revisions. The only Python rule changes are in the player calculations above. The adapter uses the frozen seeded JavaScript port in `engine-061.js`, with Gleaming XP enabled, and supplies the appropriate player inputs. Row 46 enters the shared multiplier as one third of its rank because the shared formula has a factor of three outside the parentheses. The saved build remains unchanged.
- SimenB checks Obelisk level directly, even if a player marked an eligible reward unclaimed in IOM Tools. A supplied aggregate infernal multiplier replaces the product of the external component bonuses. This can represent a profile whose exact component levels are unknown. The original Python UI accepts component levels.
- The lab supplies the new Speed Mod balance after each dig and counts rewards at the time a block breaks. This convention permits partial digs at observation boundaries. It does not reproduce an in-progress board from screenshots. Raw rolls reproduce the reference dig. Optional averaging replaces loot, XP and Gleaming rewards by their conditional means and retains the original random draws for the combat path. Use rolls for a predictive distribution.
- This compares the same build under different rules. It does not compare the builds each optimizer would recommend. Matching the source proves implementation agreement on the checked seeds. Agreement with actual play is a separate test.

## Reproduce the regression check

Run `node --test external.test.js` in the source directory. The saved fixtures come from the original Python combat loops for six synthetic profiles at seeds 0, 1, and 19. Checks cover highest stage, elapsed seconds, remaining speed, XP, seven fragment slots and all 28 block counts. They also verify that summing the per-break events reconstructs the dig, averaging preserves each combat path, and the three bonus thresholds apply only to SimenB.

To regenerate the two fixture objects from trusted local checkouts of the revisions linked above, use Python 3 and the source directory containing `oracle.json`. Save the two JSON outputs under the keys `lobo` and `simen` in `external-oracle.json`. The helper does no network access and reads only the six synthetic profiles.

```sh
python3 external-oracle.py lobo /path/to/7de0f2d
python3 external-oracle.py simen /path/to/59702b1
```
