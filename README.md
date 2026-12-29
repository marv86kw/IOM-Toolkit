# IOM Tools · community beta

The optimizer, planner and capture reader run on the device. Select Test data to review two Digsite screenshots. For successive intervals use the last After values as the new Before. The simulator uses timed swings for planning. Field samples measure net banked seconds. Keep these units separate.

The site starts with a generic example. Use My Game imports the build saved on this device only after the tester clicks it. A complete backup is best for validating a simulation. Records without a setup are useful for the reader. Receipts confirm ingestion, not accuracy.

## Local verification

Use Node 24 or later from this directory. No dependency installation is needed.

```sh
node --test *.test.js
node local.mjs
```

Open http://127.0.0.1:4176 in a browser. The temporary SQLite database is discarded when the process ends. Tests cover the arithmetic, replay protection for identical readings, receipt consent, input filtering, aggregate counts and the standalone Worker.

## Cloudflare Pages

Use a separate account on the free plan. Build with `node release.mjs release` into a fresh folder. Publish only the contents of that folder. It contains a standalone Pages module Worker and its static assets. The dashboard accepts a ZIP with index.html at the root. A Pages Direct Upload project uses manual deployments. For automatic releases, use a Pages Git integration from the start, build with `node release.mjs release` and set the output directory to `release`. Keep the repository private. Client-side JavaScript is visible to visitors.

Create a dedicated D1 database for this project, apply schema.sql once and bind it as DB to the production project. Redeploy after binding. Keep preview submissions isolated. Without a binding, submissions stay disabled and JSON export remains available. Check the live optimizer, the opt-in report preview, /thanks and /api/samples before inviting testers.

## Review

The submission endpoint accepts up to eight windows, recomputes gains and strips unrelated fields. Identical bank and reward pairs count once. Partial overlaps and alternate readings require manual review. Samples contain reviewed results, original numeric readings, corrections, selected setup and run settings. The optional credit goes into a separate table. No raw saves or screenshots are submitted. Visitors can read aggregate counts and approved credit names. Hosting providers process network traffic. Set a retention schedule, monitor the free allowance and enable abuse controls before broad distribution. There is no player authentication or automated fraud detection.

In the private D1 console, inspect pending samples with the following query.

```sql
SELECT rowid, recorded_day, submission FROM samples WHERE status='pending' ORDER BY rowid LIMIT 20;
```

Compare like builds with the same game version, automation and manual play conditions. Check level changes, purchases, overlaps, rounding and missing readings. Keep outliers for investigation. Only accept usable windows. For a reviewed row, replace the parameter with its numeric row ID and choose accepted or excluded. A database trigger updates the public counters.

```sql
UPDATE samples SET status='accepted' WHERE rowid=? AND status='pending';
```

### Reviewed corrections in v0.2.0

**Share checked answers** is a separate, optional action in the final review. Saving a build or rating an import sends no corrections. The preview lists numeric edits to screenshot readings, explicit corrections of inferred levels and individually chosen levels from ambiguous options. Relevant displayed measurements accompany upgrade choices and model corrections. The payload includes Arch level, Ascension, a random per-review receipt ID and the consent flag. The server adds the timestamp and release. Screenshots, profile JSON, Discord names, bulk confirmations and unchanged guesses are excluded.

The POST-only endpoint `/api/import-corrections` validates the values and stores a single report per receipt in D1. The table is created on first use. **Admin → Feedback → Player corrections** lists the answers and exports JSON. Treat them as player reports requiring review. A choice between possible levels is a label for ranking and does not count as an error. The solver remains deterministic and uses no training service.

### Import ratings

On the last review screen, a player can tap a thumb and optionally choose one reason for a negative rating. The rating endpoint receives a random ID for this review, the vote, optional reason, input method, and counts of inferred, confirmed and pending upgrades. D1 adds the server release and time. Changing the rating updates the same row. No screenshots, game values, save files or usernames are included. The owner dashboard shows aggregate results by release and input method under Feedback. These voluntary reports can help prioritize investigations. They do not train the solver or establish accuracy.

### Feedback and credits

Use the owner workspace at `/admin`. The private D1 console is a fallback for manual review. There is no public inbox, Discord bot, email alert or automatic issue creation. The first use of the community endpoints installs the additive tables in `community-db.js` if missing. Existing samples stay unchanged. Never commit database exports or private messages to the repository.

The form accepts up to 800 characters and records the selected type, page, timestamp and optional Discord name. The random message ID prevents duplicate retries. The inbox accepts up to 30 new messages per minute across the site. This is a small-beta limit, not a replacement for abuse monitoring.

```sql
SELECT id, submitted_at, kind, area, message, discord, public_opt_in
FROM feedback WHERE status='pending' ORDER BY submitted_at DESC LIMIT 30;

SELECT s.rowid, s.status, c.discord, c.credit_approved
FROM sample_credits c JOIN samples s ON s.capture=c.capture
WHERE c.credit_approved=0 AND s.status!='excluded' ORDER BY s.rowid DESC LIMIT 30;
```

Check the exact ID, content and requested name before approval. Discord handles are self-reported. If in doubt leave credit off. Bind the parameters or substitute the reviewed ID in the console. The queries below are separate choices.

```sql
-- Mark feedback reviewed without public credit
UPDATE feedback SET status='reviewed' WHERE id=? AND status='pending';

-- Give explicit credit for reviewed feedback with consent
UPDATE feedback SET credit_approved=1
WHERE id=? AND public_opt_in=1 AND status IN ('reviewed','closed');

-- Approve a requested name for a previously accepted sample
UPDATE sample_credits SET credit_approved=1
WHERE capture=(SELECT capture FROM samples WHERE rowid=? AND status='accepted');
```

Use `credit_approved=0` to withdraw a credit. Disable all matching entries to remove repeated credits for the same person. The public list groups distinct handles under bug reports, feedback and ideas, and accepted test data. It never includes the underlying message, capture, or profile. Duplicate captures cannot add or replace attribution. Feedback is private until deliberately reviewed and its message remains private after credit. No automatic deletion schedule is configured.

The simulator includes adapted MIT-licensed work. See NOTICE.txt.

## Bring your own build

1. Choose **Import my stats**. My Game opens with the JSON paste box, miner stats and block cards. You can also choose an IOM Tools backup.
2. In **My Game**, set the Archaeology level, highest stage, ascension, speed pool, current allocation, upgrades, cards and missing bonuses. Choose **Save game**. The profile stays in this browser on this device. **Export JSON** creates a portable backup.
3. Choose an objective and search depth. Only fragments and cards require a selection. Compare the candidate with your current allocation. **Use build** changes the local profile only. You can undo that change immediately.

Game stats exports through v2.2.66 can provide Obelisk, two idols, two pet ranks, Lynx, two skill flags, Geoduck unlock, W4 Quest 22, gilded statues, Kromak and the external infernal multiplier. Main mining floor and speed are deliberately ignored. Pet ranks use −1 for locked. Confirm the Mythic chest count if asked. Multiple counts can produce the same displayed bonus. An imported external infernal multiplier takes precedence over its components. Editing a component switches to calculation.

The first stats import starts with blank Archaeology fields if the example is still active. Subsequent stats imports update only the values they contain and retain the manual profile. A complete backup replaces it. Some legacy Archaeology profiles with settings and base_stats are supported. Verify them in My Game. The app never uploads a save or writes to the game.

### Obelisk rewards in v0.1.0

Ascension I and II require at least OB66. Higher levels stay unchanged. If the tool raised your level, switching back to no Ascension restores the earlier level unless you edited it. In **My Game → Idols & Obelisk**, Auto counts eligible rewards once. OB38 multiplies Fragment Gain by 1.05 and OB66 adds two percentage points to Loot Mod Chance. The game export omits reward claims. Choose **Unclaimed** to exclude a reward, or **Claimed** to confirm it. A choice cannot unlock a reward below its threshold. Founder Lounge is separate. The temporary OB47 boost is excluded pending measurement.

**Diggy Diggy Hole** is off for new and older builds until checked in **My Game → Account bonuses** or **Review stats → Fragment bonuses**. The game export does not provide verified spell fields. A refresh keeps your manual entries. Backups and test data carry the unlock, spell level and potency rank. The passive multiplies total Fragment Gain once by `1 + 0.15 × (1 + 0.05 × level) × (1 + 0.05 × rank)` before final stat rounding. Level 10 and rank 5 give +28.125%. The [community Arcanist planner](https://github.com/OrionAF/iom-arcanist-optimizer/blob/main/src/calc/constants.ts) supplies the base and provisional input limits (50 and 10). The active pickaxe effect, casting and spell progression are outside the Archaeology model.

## Ticks and efficiency

One timed attack costs one tick. The simulation counts ticks before resolving crosshair damage. Simultaneous Quake effects add no extra tick. Flurry and the speed pool shorten the elapsed time of a tick. Planner charges the expected ticks for whole digs, updates rates at each step and displays ticks in thousands (K) from 1,000 onward.

Farming defaults to yield per 1,000 ticks. **Advanced** can switch the search to Archaeology minutes. Both calculate a ratio of total rewards to total exposure, including failures. Changing the period on the results table only changes the display. A dig is one full stamina cycle. The max stage is the highest one seen in the final sample.

**Fragments** starts on **Efficiency**. The score is the sum of the six fragment quantities multiplied by their respective weights, divided by the chosen exposure. Dirt has zero fragment drops. Balanced uses approximate square roots of tier 1 XP relative to Common, rounded for convenience. These are adjustable preferences, with no claim of in-game exchange value.

| Preset | Common | Rare | Epic | Legendary | Mythic | Divine |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Balanced | 1 | 1.5 | 2.5 | 5 | 7 | 12 |
| Quantity | 1 | 1 | 1 | 1 | 1 | 1 |
| Rare focus | 1 | 2 | 4 | 8 | 16 | 32 |

Custom weights are stored locally. At least one available rarity needs positive weight. Only efficiency uses these weights. Completed optimizer results remain in memory by objective when switching screens. Replacing a build or changing simulation settings clears those results.

## Planner

### Stage odds (v0.4.1)

Stage push still optimizes mean finishing stage. On the fresh verification digs, **most likely** is the mode of the final stage. **Top 10%** is the highest stage reached or passed in at least 10% of digs. **Sample peak** includes its hit count and can vary with the sample size. The planner derives these stages from the same histogram.

Each tick budget estimates the chance of entering a stage at least once from a fresh dig with automatic restarts. We assume independent digs with an unchanged build and initial speed pool. For each time t, add the number of successful digs entering by t to the sum of F(t − d) over missed digs of duration d, then divide by the sample count. Take F(t) = 0 for negative t. The first time F crosses each probability gives its budget. Rare, long waits use a coarser grid that rounds durations up. Fewer than five hits suppresses a budget. These are model predictions. Sampling uncertainty and differences from actual gameplay can affect them. Per-dig traces stay transient in the worker.

### Farm + Push (v0.4.0)

Plan one to five levels, default three. Enter current balances and XP within this level under **Balances & XP**. Empty fields start at zero. No route changes the saved game.

- Finish **Stage push** and **Fragments → Efficiency** per 1,000 ticks in Archaeology, or let **Build plan** run a Quick search for each missing build. Only the recommended build (or the retained current build) from fresh verification is stored. Changing the record, level, ascension, speed pool, bonuses, upgrades or cards invalidates both. Fragment weights affect only Farm. Changing the active allocation preserves compatible baselines.
- Each step spends estimated ticks for whole digs and credits XP and all six fragment types to one balance. Each upgrade debits its own currency. Purchases compete over the remaining XP horizon. The planner screens gains in six paired digs, retests promising ranks in groups of three on 40 fresh pairs, and favors supported relative gains with lower cost and less waiting. A usable stat point is a fallback if no other rank demonstrates a gain. Each new point is tested on every legal stat on both builds. The two leading choices are retested. Existing allocations stay in place. Changed states use 96 new digs per build.
- At each decision the planner compares farming to the next level, pushing now and farming to fund an upgrade first. It favors a higher supported stage, then weighted fragments per tick. A push can occupy the whole level. It stops to buy a funded upgrade, unlock a shop row, apply a Bonker increase, handle speed depletion or level up. Ranks are limited by actual caps and balances. It replans from each new state. This is a rolling forecast and can miss routes requiring several individually weak upgrades.
- At least five simulated digs must support a new stage. The lower Wilson endpoint for per-dig success must give at least the selected chance of reaching it once across the charged independent attempts. The peak range uses the empirical distribution of the maximum over those attempts.
- Farm and Push each default to 85%. **Builds** shows approximate confidence intervals for weighted reward per 1K ticks and average stage. Farm uses the standard error of the ratio of totals. Push also shows a Wilson interval for beating the record in one dig. Each setting controls the paired upgrade comparisons for its build. These intervals describe Monte Carlo uncertainty at a single state. They exclude model error and uncertainty accumulated over the full route.
- **Route** shows incremental ticks. Expand a step for its split and cumulative ticks. **Income** lists credits, spending and closing balances. **Copy** exports plain text. The last plan and verification summaries are kept in the browser.

### Single-objective views

**Next buys** compares available upgrades for any of the four objectives. **Level path** starts with XP and forecasts the next one to five or ten levels. Change the objective to plan point spending around another yield. Neither view changes your saved game. The last completed plan is kept locally for the same profile. Copy shares only the plan text.

- **Current** starts from the saved allocation. **Quick search** tries a new starting build and accepts it only after the optimizer's fresh comparison. Each earned point is tried in every legal stat using 16 common seeds. Points already allocated stay put.
- **Balances & XP** accepts fragments, XP earned within this level, and an optional gem spending limit. Unspecified values start at zero. Gems have no simulated income. A backup may supply six numeric `profile.fragments` entries in Common through Divine order.
- **Compare** shows what the next rank costs, its effect, and the wait at initial rates. Select **First** to simulate that buy even if its gain is uncertain. **Income** shows starting yields and projected remaining balances.
- Each step samples 120 runs at the projected record and speed. The planner estimates whole runs to fund each purchase. All fragment types, XP and speed accrue simultaneously. Level changes, pool exhaustion or purchases trigger another estimate. The route stops after 40 events or, in Next buys, ten projected levels.
- Candidates are screened on 20 paired runs. Gain divided by (1 + runs needed) favors useful upgrades available sooner. Up to three candidates with nonzero changes plus the player's pinned choice are retested on 120 fresh pairs. Automatic choices must pass the same gain check as the optimizer. These comparisons are estimates and do not establish a globally optimal path.
- A record change requires a per-run 95% Wilson lower bound of at least 5% and a projected chance of at least 90% over the runs already charged to that step. Reaching one stage covers intermediate floors. New records take effect on the next step. No separate push time is added.
- The XP curve from the reference Pathfinder is an estimate of 10 × 1.2^(level + 1). Fragment costs use two decimal places and the UI rounds large prices up for display. Tick estimates assume average yields. Cards, idols, ascension and other external bonuses are held fixed. Update the profile after changing them.

The planner draws on the [CIFI Hunter Stats Optimizer](https://cifi.mysticdrew.net/) and the upgrade timeline in [CIFI Toolkit](https://www.cifi-toolkit.com/). The cost tables and XP curve derive from the MIT reference identified in the license notice.

## Finding upgrade levels

In **My Game**, paste your game JSON and add your miner stats and card screenshots. Choose files or paste images with Ctrl/Command + V or **Paste screenshot**. Choose the destination if several readers are available. Native JSON paste stays separate.

Highest stage and Ascension determine visible upgrades. Gem caps still use Arch level. The Arch Infernal unlock is confirmed separately or inferred from an owned Infernal Arch card. Unseen cards use the first stage for their tier and family. Previously owned cards can carry across Ascension. The tab remembers open sections, filters and scroll position. Unsaved edits trigger a choice before navigating away. Check **Manual fill** and select **Review stats**. Hestia and Hades are read from the game export when available. Unread fields are highlighted separately from zero values. You can also start from **Enter manually**. Check the level, record, ascension, assigned points and Diggy status. Enrage can be checked automatically. A blank reading is ignored. Zero is a measurement.

The local reader matches numeric glyphs and separators on the miner stats and Digsite screens. It reads card border colors in the fixed Archaeology grid. You can correct the grades or restore a backup. Cropping, language, layout and scaling can affect accuracy. Review the recognized values. Images stay on the device. Test data holds the two Digsite images for review until the sample is saved, removed or reset.

**Upgrades screenshots** accepts overlapping full-width English captures. The reader checks current/max pairs, known word shapes and eligible level caps. Review the image crops, select any unknown names and resolve conflicting duplicates. A missed row stays unresolved. Enter **Speed pool** manually. Tap a possible value to confirm an upgrade, or type a value and use Enter or **Input value**. The record comes from Highest Stage in Miner Stats. The optimizer shows the chosen candidate’s highest simulated stage, difference from that record and share of verification digs strictly above it. Push ranking still uses average performance. Applying a build leaves the game record unchanged.

The local import worker checks Enrage, bundles, eligible Obelisk claims, Founder, DC14, Mythic chests and total Infernals against the observed stats. Where possible, the gold crosshair multiplier bounds the Infernal count. Manual entries and imported bonuses take priority. The wizard ranks remaining questions by how much they divide the candidate combinations and uses shared readings to prioritize large groups. An answer narrows the next set. Saved levels that still fit can be confirmed together. Changed Ascension or a lower level starts a fresh progress draft. Only a save replaces the local profile.

The solver uses `player.js` to narrow each unlocked upgrade from zero through its cap, subject to the current allocation, card effects, bonuses and optional known levels. For each displayed measurement it checks bounds and enumerates small combinations, with rounding tolerance. Only a single remaining value can be applied. A single candidate depends on correct readings and bonuses. The solver does not prove that all upgrades are jointly feasible.

**Calculate upgrades** opens the review. An unmatched reading stays visible. For Fragment Gain, check Founder Lounge, Mythic chests, the Archaeology bundle, Divine Challenge 14, Geoduck and Diggy Diggy Hole. You can explicitly exclude a reading for this calculation. Back on the stats step it is included again. The review shows inferred, confirmed and outstanding levels separately. Each answer recalculates the remaining levels. **Review build** opens the final review. **Correct an inferred level** overrides one level without changing other estimates. The result may no longer reproduce the stats screenshot. Pending upgrades retain their previous values or zero. **Edit in My Game** returns to the draft. The final save writes the build to local storage.

An `iom-tools/progress-1` update carries a profile with level, ascension, record, stat points, upgrades and selected account fields. Review it before saving. It preserves your existing card table, speed pool and omitted account fields. Full backups still replace the profile.

## What the scores mean

| Objective | Score |
| --- | --- |
| Stage push | Highest average stage reached per run. Peak stage is shown separately. |
| XP | Total Archaeology XP per selected unit |
| Fragments | Weighted Efficiency or one rarity across all tiers per selected unit |
| Cards & shards | Blocks of the exact chosen rarity and tier mined per selected unit |

The last objective measures opportunities for drops, assuming fixed drop odds per eligible block. It makes no prediction about cards or shards awarded. Stage ranges show the first and last possible appearances. Scripted floors can skip a block within a range. Each trial starts at floor 1 with the selected speed pool, runs until stamina is spent and includes time spent on failures. Minutes are Archaeology time. Wall-clock speed, manual resets and long-term evolution of the pool are outside this model.

## Search and validation

The worker explores different legal stat allocations, keeps distinct leaders, moves points between neighboring stats, reranks finalists and tests up to two alternatives against the current allocation on fresh paired seeds. The initial search includes moves around the saved allocation. Repeating a search uses the same seed by default. Search details can start an independent rerun. Transferred points cannot exceed the caps. Upgrades and bonuses remain fixed. The display counts distinct builds and all simulated runs. The search pattern draws on [CIFI Toolkit](https://cifi-toolkit.com/borge) and [Hunter Simulator](https://cifi.mysticdrew.net/hunter/index.html).

| Depth | Initial splits, up to | Neighbor group, up to | Fresh trials per build |
| --- | ---: | ---: | ---: |
| Quick | 56 | 36 | 250 |
| Balanced | 136 | 84 | 1,000 |
| Deep | 300 | 160 | 4,000 |

The optimizer accepts 100–20,000 iterations per final build. The first three passes scale with this number via `samples` in `scoring.js`. The count displayed in the controls is an upper bound that includes all passes. Fewer unique builds may be available. Planner uses its own short sampling budgets. The worker streams counts from real simulations, including progress within long tests.

To reduce variance, the optimizer and planner use conditional means for XP, loot and Gleaming Floor rolls after rounding base rewards. These rolls cannot change which blocks break. Combat, speed and stamina remain random. Replay retains individual rolls. Search intervals describe estimates of mean performance, not the spread of individual digs.

A candidate is recommended only when the paired change exceeds an approximate 95% margin (Bonferroni-adjusted for two alternatives) and there are at least five paired runs where the candidate goes deeper for push, or five positive farming trials for the candidate. Farming uses a linearized ratio of totals. This is a stochastic search with sampling error. The range is approximate and can be unreliable for sparse observations. A search cannot guarantee the global optimum. The comparison shows the seed for reproducing the search with the same inputs in code.

- `profile.js` handles imports and validation. `player.js` applies caps and bonuses.
- `tables.js`, `random.js` and `engine.js` define floor data, seeded rolls and the combat loop.
- `search.js` and `worker.js` handle ranking, progress and comparison. The UI uses `app.js` and `editor.js`.
- `oracle.json` contains six reference profiles and 30 Python runs each. Each row stores the highest stage, elapsed seconds, XP, fragments by rarity and block counts by ID. Tests use exact floors, times and counts and floating-point tolerances for XP and fragments.

Two older reference profiles combine Ascension with OB0. Their expected values are preserved by explicitly disabling the two rewards in those parity tests. Separate regression tests check that importing those profiles with default claims now matches OB66.

The Gleaming Floor upgrade adds 3% of the base multiplier per level. A displayed +63% on 3× gives 4.89×. The earlier additive formula yielded 3.63×. The Python fixtures use this one correction, with the reference property evaluated as `3 * (1 + F46) * (1 + infernal_dirt4)`. This changed rewards in 59 of the 180 runs. All floors, times and block counts stayed the same.

Resource labels use system-font initials and color, with no game sprites.

The model derives from an MIT community simulator and includes proposed Obelisk and Founder changes. See [source revisions and license](NOTICE.txt). Agreement with those revisions is a regression check. The Diggy stacking rule is community confirmed. Its exact in-game rounding still needs a paired measurement. Use the tool as an estimate.

## Owner workspace

Open /admin on the production site and choose the private owner JSON file. The sign-in page is public. Only the production origin can request data. A short-lived signed proof establishes a 30-minute session held in tab memory. Lock ends it early. D1 keeps only the session digest, consumed nonce and expiry. Expired entries are removed on the next login. The local development server uses a separate, temporary database.

Keep the private file out of Git, messages, public storage and project uploads. Possession grants owner access. To rotate, generate a new P-256 signing key pair offline, store the private JWK in a private file under the key field with format iom-owner/1 and replace only ownerPublic in owner-api.js with the public JWK. Redeploy. Sessions are scoped to the verification key. Never reuse or restore a compromised key.

Use Feedback and Test data to review each submission. Credits requires a separate approval per contribution. Reopening or excluding a submission revokes its approval. Other approved contributions can still list the same handle.

Model lab runs the current engine locally against accepted windows. It compares yield rates across different clocks and reports exclusions. It does not validate a maximum floor from end-of-window snapshots. The nearest-neighbor and median comparisons use earlier submission dates only. Game versions and ascensions are matched. Repeated builds are grouped, but different builds may belong to the same anonymous player. Validate conclusions with independent players. Practice data is generated on demand and never submitted.
