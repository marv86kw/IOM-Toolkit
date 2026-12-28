# IOM Tools

Private V1 of a build optimizer for Idle Obelisk Miner Archaeology. The app runs locally in the browser and ships without runtime dependencies. The example is a test profile. It is safe to experiment before importing.

## Run

Serve the app over HTTP so the browser can load modules and the search worker. From the repository root run

```sh
python3 -m http.server 8000 --directory . --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8000). Run the regression suite with Node.js 20+ using `node --test *.test.js`.

## Bring your own build

1. Choose **Import JSON**. Select a stats export, paste JSON, or load an IOM Tools backup. Review the detected fields.
2. In **My Game**, set the Archaeology level, highest floor, ascension, speed pool, current allocation, upgrades, cards and missing bonuses. Choose **Save game**. The profile stays in this browser on this device. **Export JSON** creates a portable backup.
3. Choose an objective and search depth. Only fragments and cards require a selection. Compare the candidate with your current allocation. **Use build** changes the local profile only. You can undo that change immediately.

Game stats exports through v2.2.66 can provide Obelisk, two idols, two pet ranks, Lynx, two skill flags, Geoduck unlock, W4 Quest 22, gilded statues, Kromak and the external infernal multiplier. Main mining floor and speed are deliberately ignored. Pet ranks use −1 for locked. Enter the Mythic chest count separately. An imported external infernal multiplier takes precedence over its components. Editing a component switches to calculation.

The first stats import starts with blank Archaeology fields if the example is still active. Subsequent stats imports update only the values they contain and retain the manual profile. A complete backup replaces it. Some legacy Archaeology profiles with settings and base_stats are supported. Verify them in My Game. The app never uploads a save or writes to the game.

## Finding upgrade levels

In **My Game**, set cards and account bonuses, then open **Find upgrades from stats**. Read a full-width portrait screenshot of the English two-column stats panel or type any available readings. Check the level, record, ascension, assigned points and whether Enrage was active. A blank reading is ignored. Zero is a measurement.

The local reader matches numeric glyphs and separators. It recognizes the stats screen only. Cropping, language, layout and scaling can affect accuracy. Review the recognized values. The image is discarded after reading and never sent to a server.

The solver uses `player.js` to narrow each unlocked upgrade from zero through its cap, subject to the current allocation, card effects, bonuses and optional known levels. For each displayed measurement it checks bounds and enumerates small combinations, with rounding tolerance. Only a single remaining value can be applied. This is conservative constraint filtering, not an exhaustive proof of joint feasibility. Incorrect assumptions or an unsupported bonus can bias the result. Conflicts stop application.

Enter a known level and choose **Recalculate** to narrow the rest. Unresolved fields keep prior values or zero and are flagged for review. **Apply to My Game** edits the draft. Save explicitly to keep it. Use **Below max** when only a few upgrades are unfinished. Search by name to edit a maxed row.

An `iom-tools/progress-1` update carries a profile with level, ascension, record, stat points, upgrades and selected account fields. Review it before saving. It preserves your existing card table, speed pool and omitted account fields. Full backups still replace the profile.

## What the scores mean

| Objective | Score |
| --- | --- |
| Floor push | Highest average floor reached per run. Peak floor is shown separately. |
| XP | Total Archaeology XP divided by total simulated minutes |
| Fragments | Chosen rarity across all block tiers per simulated minute |
| Cards & shards | Blocks of the exact chosen rarity and tier mined per simulated minute |

The last objective measures opportunities for drops, assuming fixed drop odds per eligible block. It makes no prediction about cards or shards awarded. Floor ranges show the first and last possible appearances. Scripted floors can skip a block within a range. Each trial starts at floor 1 with the selected speed pool, runs until stamina is spent and includes time spent on failures. Minutes are Archaeology time. Wall-clock speed, manual resets and long-term evolution of the pool are outside this model.

## Search and validation

The worker explores different legal stat allocations, keeps distinct leaders, moves points between neighboring stats, reranks finalists and tests one candidate against the current allocation on fresh paired seeds. Transferred points cannot exceed the caps. Upgrades and bonuses remain fixed. The display counts distinct builds and all simulated runs. The search pattern draws on [CIFI Toolkit](https://cifi-toolkit.com/borge) and [Hunter Simulator](https://cifi.mysticdrew.net/hunter/index.html).

| Depth | Initial splits, up to | Neighbor group, up to | Fresh trials per build |
| --- | ---: | ---: | ---: |
| Quick | 56 | 36 | 120 |
| Balanced | 136 | 84 | 360 |
| Deep | 300 | 160 | 900 |

A candidate is recommended only when the paired change exceeds an approximate 95% margin and there are at least five paired runs where the candidate goes deeper for push, or five positive farming trials for the candidate. Farming uses a linearized ratio of totals. This is a stochastic search with sampling error. The range is approximate and can be unreliable for sparse observations. A search cannot guarantee the global optimum. The comparison shows the seed for reproducing the search with the same inputs in code.

- `profile.js` handles imports and validation. `player.js` applies caps and bonuses.
- `tables.js`, `random.js` and `engine.js` define floor data, seeded rolls and the combat loop.
- `search.js` and `worker.js` handle ranking, progress and comparison. The UI uses `app.js` and `editor.js`.
- `oracle.json` contains six reference profiles and 30 Python runs each. Each row stores the highest floor, elapsed seconds, XP, fragments by rarity and block counts by ID. Tests use exact floors, times and counts and floating-point tolerances for XP and fragments.

The Gleaming Floor upgrade adds 3% of the base multiplier per level. A displayed +63% on 3× gives 4.89×. The earlier additive formula yielded 3.63×. The Python fixtures use this one correction, with the reference property evaluated as `3 * (1 + F46) * (1 + infernal_dirt4)`. This changed rewards in 59 of the 180 runs. All floors, times and block counts stayed the same.

The model derives from an MIT community simulator and includes proposed Obelisk and Founder changes. See [source revisions and license](NOTICE.txt). Agreement with those revisions is a regression check. Independent in-game validation is still needed, including later bonuses such as Diggy. No extra multiplier is assumed for an unverified bonus. Use the tool as an estimate.
