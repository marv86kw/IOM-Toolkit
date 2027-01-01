# IOM Tools

A community Archaeology simulator and build planner for **Idle Obelisk Miner**. Compare your current stat split with other builds, estimate how many ticks a new record might take, and decide what to buy next.

[Open IOM Tools](https://iom-tools.pages.dev/#optimizer) · [Patch notes](https://iom-tools.pages.dev/patches/) · [Technical changelog](CHANGELOG.md) · [How the model works](https://iom-tools.pages.dev/?model) · [Test data](https://iom-tools.pages.dev/pilot)

[Dino and idols](DINO.md) covers quest XP, rank targets and fragment budgets.

## Choose a goal

| Goal | What the optimizer ranks |
| --- | --- |
| Stage push | Average stage reached before stamina runs out |
| Fragments | One fragment type or a weighted mix of all six |
| XP | Archaeology experience gained |
| XP + fragments | Your preferred balance of XP and weighted fragments |
| Cards & shards | Blocks broken for a chosen family and tier |

Farming scores use yield per 1,000 ticks by default. You can change the weights and units in **Advanced**. A block count measures chances to earn a drop. The game rolls the reward.

## Try a build

1. Start with the example, or open **My Game**. Paste your game export, add miner stats and block card screenshots, then confirm any missing bonuses.
   Turn on **Show unowned and completed cards** and use fixed order before capturing all 28 slots. Use **Edit card grades** to correct a scan. Check your Ascension, choose the grades, then select **Apply cards** and **Save game**. The separate **Infernals** upload reads Total Infernal Cards across every set. You can also enter it by hand.
   Check **Founder** to enter your tier. Use the middle **Relics → Summary** count for Mythic chests. Exclude Mythic rolls from regular chests.
   On Digsite, the **Speed Mod Pool** is immediately left of Banked Seconds. Tap **?** for an example.
   Add **Upgrades** screenshots. Overlap is fine. If you hid maxed upgrades, use the full list to fill missing ranks at their current caps. A capture from the top through the first fragment upgrades can fill the missing gem ranks alone. For a middle or bottom crop, use visible rows only.
2. In **Archaeology**, choose a goal and select **Find best build**. Compare the proposed split with your current one. The sample peak can come from a single lucky dig.
3. Open **Planner** to compare purchases or plan up to five levels of farming and pushing. It reuses compatible search results and runs a Quick search for any missing baseline.

**My Game** starts with import on your first visit. Once you save, it opens your stat points and unfinished upgrades. Review uncertain readings or filter for changed levels before saving. Export a JSON backup before clearing site data or changing devices.

## XP and fragment priorities

Select **XP + fragments**. The slider sets XP priority. **Edit frag weights** sets each rarity’s value. At 50%, gaining 1% XP matters as much as gaining 1% weighted fragments. The endpoints rank only XP or only fragments. The results show both changes, including any loss.

The mixed score uses the weighted geometric mean of the two total rewards divided by their common time base. Both reward streams come from the same digs. The paired uncertainty estimate uses both rates and their shared denominator. Multiplying every weight by the same positive factor changes the displayed score but preserves the order. Single-goal plans use ticks. See [Dino and idols](DINO.md) for the separate quest search.

Full screenshots and game exports stay in your browser. Sharing reviewed test data, feedback or corrections is optional.

## Optional import debugging

Full screenshots and exports stay local. My Game can offer a single crop when a player fixes a recognized row or slot. A player sees the actual crop, field and change before choosing whether to share it. Sharing requires a separate checkbox and **Send this crop**. Accepting the value or leaving review drops the temporary pixels. Numeric feedback and training submissions have separate controls and never attach images.

For a deployment, bind a dedicated private Workers KV namespace as `DEBUG_CROPS` alongside the existing D1 database. With the binding absent the endpoint refuses uploads. Each KV value contains one normalized RGB tile, its field and correction, tool version and expiry. It expires after 72 hours. D1 holds only an opaque ID, times and state. **Feedback → Temporary import crops → Reviewed · delete** revokes access before deleting the KV value. A failed delete stays inaccessible and can be retried. The owner queue needs an authenticated owner session. Never use a public namespace or log request bodies.

## Compare a dig

After a search, select **Compare with a run** and choose the split you actually used. Add a Digsite screenshot before and after spending about 20K banked seconds in rabbit mode. Stay at the same Arch level and avoid manual taps, upgrades and purchases. You can start mid-dig.

The comparison scales your search's final XP and fragment rates to the net banked seconds spent. Without a search it replays your saved build for 128 digs with expected XP and fragment rewards. Gleaming increases fragments only. Positive error means the model predicted too much. A pair of screenshots cannot establish the highest stage reached between them.

The comparison also samples 400 windows from 256 simulated digs with reward rolls enabled. It estimates the middle 85% of outcomes for each gain. Rounding can leave a comparison inconclusive. This range describes variation in simulated play. A single result outside the range can happen by chance.

Use a full screenshot or adjust the crop to the game window. The reader uses the image dimensions and game panels, without identifying your device. Check the readings and keep the result private or opt in to sharing. The review queue accepts samples from 1,000 banked seconds. Model Lab independently replays accepted builds so it can compare model versions.

For a deeper check, [run a local reward study](BENCHMARK.md) on an example or a Test data export. XP projections are still being validated.

## Release history

[Launch and early beta](CHANGELOG.md#launch) · [v0.1.0](CHANGELOG.md#v010) · [v0.2.0](CHANGELOG.md#v020) · [v0.3.0](CHANGELOG.md#v030) · [v0.4.0](CHANGELOG.md#v040) · [v0.5.1](CHANGELOG.md#v051) · [v0.6.0](CHANGELOG.md#v060) · [v0.6.1](CHANGELOG.md#v061) · [v0.6.2](CHANGELOG.md#v062) · [v0.7.0](CHANGELOG.md#v070) · [Latest patch notes](https://iom-tools.pages.dev/patches/) · [v0.7.2](CHANGELOG.md#v072) · [v0.7.2 combat study](https://iom-tools.pages.dev/model-study-072) · [v0.7.3](CHANGELOG.md#v073) · [v0.7.4](CHANGELOG.md#v074) · [v0.8.0](CHANGELOG.md#v080) · [Model Report](https://iom-tools.pages.dev/model-study)

The [full changelog](CHANGELOG.md) covers launch and every numbered beta release. It includes SimenB’s Obelisk and Founder changes and the [Block Bonker fix](https://github.com/lobogrande/IoM-Arch-Optimizer-Web/pull/69). The original Pathfinder used its S200 search limit as the player record. IOM Tools uses your saved highest stage, with the bonus capped at S100.

## Find your way around the code

| Question | Start here |
| --- | --- |
| How are stats and upgrades reconstructed? | [Screenshot reader](scan.js), [upgrade reader](upgrade-reader.js), [inference](joint.js) |
| What happens on each swing? | [Player bonuses](player.js), [block tables](tables.js), [dig engine](engine.js) |
| How does one build beat another? | [Objectives](scoring.js), [search and paired comparisons](search.js), [stage probabilities](stage-odds.js) |
| When does the planner switch builds? | [Baseline checks](baselines.js), [farm and push decisions](rotation.js), [upgrade costs](costs.js) |

The browser runs seeded simulations in a Web Worker. Each finalist faces the current build on fresh, paired digs. A higher average alone can be too close to call. More iterations reduce sampling noise, but they cannot correct an inaccurate game rule.

## Run locally

Use Node.js 24 or later. Install the pinned dependencies before running the local server.

```sh
npm ci
node --test *.test.js
node local.mjs
```

Open [localhost](http://127.0.0.1:4176). The local server uses a temporary database. The [engine tests](archaeology.test.js) include 180 seeded reference digs across six profiles. The frozen v0.6.1 replay checks stages, time, block counts and fragments. The [combat and comparison tests](v062.test.js) check cooldown carryover, crits, targeting, reward totals, range estimates and capture geometry. A separate compatibility replay preserves all original XP assertions. [Reward tests](diagnostics.test.js) cover the corrected Gleaming rule.

For a reproducible report, include the objective, search depth, iteration count, seed from **Search details**, and expected and observed results. Use **Feedback** on the site. Keep personal saves and screenshots out of public reports.

Keep engineering details in [CHANGELOG.md](CHANGELOG.md). Write one short Markdown file per release for players. See the [patch notes guide](PATCHES.md) and [template](PATCH-TEMPLATE.md).

## Credits

The mining rules draw on [lobogrande’s Archaeology optimizer](https://github.com/lobogrande/IoM-Arch-Optimizer-Web/tree/7de0f2d99b2e470486a6cfe92e27d50db8572b90) and [SimenB’s Obelisk and Founder changes](https://github.com/SimenB/IoM-Arch-Optimizer-Web/tree/59702b1b79f1a485dc7f5d43e57a1bcb934d7160). [CIFI Toolkit](https://cifi-toolkit.com/borge) and [Hunter Simulator](https://cifi.mysticdrew.net/hunter/index.html) inspired the search and visualization. See [NOTICE.txt](NOTICE.txt) for the upstream MIT license and attribution.

The [Thank you page](https://iom-tools.pages.dev/thanks) includes the people who tested mechanics, reported bugs and shared dig results. Pickle independently tested crosshairs and helped us check the timing and rounding rules.

Players can request public credit when they send a report, idea or test run. A Discord name alone stays private. In **Credits**, use **Review & credit** for feedback or **Accept & credit** for a test run. Reviewing without credit leaves the name unpublished. The **Unpublished** filter includes earlier requests and withdrawn credits. Check the record before approving a name. Reopening or excluding a contribution removes its credit. A different approved contribution can still list the same player.

The page combines public project acknowledgments with approved names from the submissions database. Each username appears once per category. Private messages, screenshots and builds stay off the page. Import ratings and corrections are anonymous.

IOM Tools is an independent community project.
