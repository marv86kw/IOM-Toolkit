import { modes, samples, iterations } from './scoring.js'
import { toolkitVersion } from './community-rules.js'

const fmt = (n) => n.toLocaleString('en-US')
const names = { quick: 'Quick', normal: 'Balanced', deep: 'Deep' }

// Display the optimizer's real budgets, even when the user has edited the slider.
export function modelGuide(mode, input) {
  const valid = Number.isInteger(input) && input >= 100 && input <= 20000
  const [initial, , , nearby, , finalists] = modes[mode]
  const counts = samples(mode, valid ? input : iterations[mode])
  const phases = ['Explore', 'Refine', 'Rank', 'Verify']
  const limits = [initial, nearby, finalists + 1, 3]
  const steps = phases
    .map(
      (name, i) =>
        `<tr><th scope="row">${name}</th><td>${limits[i]}</td><td>${fmt(counts[i])}</td></tr>`,
    )
    .join('')
  return `<div class="model-guide">
    <p>Each dot represents a stat split. A Web Worker runs seeded Monte Carlo digs in your browser, then tests the strongest splits against your current build.</p>
    <section aria-label="Simulation budget">
      <div><b>${names[mode]} ${valid ? 'search' : 'defaults'}</b><span>${toolkitVersion}</span></div>
      <table aria-label="Search settings by pass"><thead><tr><th scope="col">Pass</th><th scope="col">Max builds</th><th scope="col">Digs / build</th></tr></thead>
      <tbody>${steps}</tbody></table>
    </section>
    <details><summary>How a dig works</summary>
      <p>Each dig starts at S1. The engine fills 24 positions from a fixed layout or the stage’s block odds. The miner works across rows, reversing direction each row. Armor penetration reduces the armor on each block before damage is calculated.</p>
      <p>One timed swing costs one tick. Crosshair and Quake damage add no extra ticks. Critical hits, ability timing, speed and stamina refunds can change which blocks break before stamina runs out.</p>
      <p>The v0.7.2 model checks each unmarked block every 0.8 seconds of attack time. A blue mark fires at the next check if the block survives. When it breaks the miner’s target, the regular hit moves to the next block on that stage. Red marks stay until the block breaks.</p>
      <p>Adam flagged the crit rolls on regular and gold Auto-Taps. Gold multiplies the damage after the crit. Cooldowns carry across digs. Marks and active buffs reset. <a href="/model-study" target="_blank" rel="noopener">Timing tests and measured errors</a></p>
      <p>XP Mod increases XP. Gleaming and Loot Mod multiply fragments together. Search uses their expected multipliers to reduce noise. For example, a 20% chance of triple loot gives 1.4× on average.</p>
    </details>
    <details><summary>How the search picks a build</summary>
      <p>Explore starts with your build, small changes and random splits that respect your caps. Refine moves 1, 2, 4 or 8 points around several leaders. Rank retests the shortlist. Some passes have fewer legal builds than the limit above.</p>
      <p>Verify compares up to two alternatives with your build using fresh seeds. Both sides of each comparison start from the same seed. This pairs the trials and reduces noise in the difference.</p>
      <p>A recommendation needs a gain larger than the approximate 95% margin of error, adjusted for two comparisons when needed. Push also needs five paired wins. Farming needs five positive yields. Repeating the same search uses the same seed unless you change it under Search details.</p>
    </details>
    <details><summary>How each goal is scored</summary>
      <p><b>Stage push</b> ranks the average finishing stage. A lucky peak counts as a single dig.</p>
      <p><b>Dino Quest</b> ranks quest XP per 1,000 ticks. Each stage cleared from S110 onward earns one point.</p>
      <p><b>XP</b> and <b>Fragments</b> divide total rewards by total ticks or Archaeology minutes, including zero-yield digs. Efficiency multiplies each rarity’s count by its weight from Advanced before adding them together.</p>
      <p><b>XP + fragments</b> balances the two rates using a weighted geometric mean. A 70% XP priority gives a 1% XP gain about 7/3 as much influence as a 1% gain in weighted fragments. Scaling all rarity weights equally leaves the ranking unchanged.</p>
      <p><b>Cards &amp; shards</b> counts blocks broken for your chosen family and tier per unit of play. The actual drops depend on unlocks and luck.</p>
    </details>
    <details><summary>Stage odds and ticks</summary>
      <p>Most likely is the most common finish. Top 10% is the highest stage reached or passed in at least one in ten digs. The sample peak may have occurred only once.</p>
      <p>The 50%, 80% and 90% columns estimate the ticks for reaching a stage at least once. The calculation combines the full length of each failed dig with the time to first enter the stage on a success. It assumes automatic restarts with the same build and starting Speed Mod Pool.</p>
      <p>For example, at 10% per dig, seven independent digs give a 52.2% chance of at least one hit. With fewer than five observed hits, the table withholds a tick estimate.</p>
    </details>
    <details><summary>When the planner switches builds</summary>
      <p>Farm + Push starts with your verified stage and efficiency builds or runs a Quick search for each missing one. It compares pushing now, farming to level up and farming to afford an upgrade. Both splits share XP, speed and fragment balances.</p>
      <p>For a new record, the planner uses the lower end of a Wilson interval for the per-dig chance. It needs at least five hits and enough attempts to meet your selected probability. It checks the route again as purchases, unlocks, speed and stat points change. This short lookahead can miss longer upgrade combinations.</p>
    </details>
    <details><summary>Imports and account bonuses</summary>
      <p>Save game keeps the build in this browser. Export a backup before changing devices. The import reads screenshots here. If you correct a value, you can preview and send one small crop for debugging. That choice is separate from sharing numbers. The maintainer deletes it on review, and unreviewed crops expire after 72 hours.</p>
      <p>My Game combines the stats export with local digit matching and card border colors. It tests eligible upgrades against the rounded stats. The solver discards impossible levels using stat bounds, then checks small combinations. When several combinations still fit, your answers narrow the remaining choices.</p>
      <p>Block Bonker uses the saved highest stage, up to S100. At S40 it adds 40% to damage and maximum stamina. Ascension I and II imply at least OB66. You can mark unclaimed rewards manually.</p>
      <p>Overlapping upgrade screenshots count identical ranks once. Conflicts need review. When you confirm the game hides maxed upgrades and the captures cover the visible list, the wizard checks suggested caps together against the stats before asking you to apply them.</p>
      <p>Diggy Diggy Hole multiplies fragment gain by 1 plus its passive bonus. The bonus is 15% × (1 + 0.05 × spell level) × (1 + 0.05 × potency rank). Exact in-game rounding still needs confirmation.</p>
    </details>
    <details><summary>Validation and credits</summary>
      <p>The v0.6.1 compatibility tests compare six profiles across 30 seeds each against Python reference digs. They check stages, time, fragments and block counts. The original XP fixtures use a separate replay of the previous rule. More iterations reduce sampling noise. Player observations help identify differences from the game itself.</p>
      <p>Replays use 128 seeded digs and average reward rolls. On a recorded Gleaming stage, the XP balance rose by about 8K across 16 blocks. Applying the 5.07× bonus to XP would have predicted about 40K. The model now applies that bonus to fragments alone. Longer XP forecasts still need validation.</p>
      <p>IOM Tools uses a JavaScript engine adapted from lobogrande’s mining rules and SimenB’s Obelisk and Founder changes. CIFI Toolkit and Hunter Simulator inspired the search display. IOM Tools is an independent fan project.</p>
      <a href="./NOTICE.txt" target="_blank" rel="noopener">Source credits and upstream MIT license ↗</a>
    </details>
    <div class="model-links">
      <a href="/patches/" target="_blank" rel="noopener">Patch notes ↗</a>
      <a href="https://github.com/marv86kw/IOM-Toolkit" target="_blank" rel="noopener">Source on GitHub ↗</a>
    </div>
  </div>`
}
