# Writing IOM Tools patch notes

The public site reads the short player notes in `patch-*.md`. The repository keeps the engineering history in [CHANGELOG.md](CHANGELOG.md). Both use the same version and date. The signed-in Model Lab is independent of the publishing process.

## A small update

1. Add the engineering entry to `CHANGELOG.md` in the existing format and set `toolkitVersion` in `community-rules.js`. Use a distinct version for a new patch. Leave old notes under their original versions.
2. Copy [PATCH-TEMPLATE.md](PATCH-TEMPLATE.md) into `patch-vX.Y.Z.md` with the matching version. Write one title, two to four bullets and a one-paragraph blockquote for the reason. Keep a blank line between those three parts. The first bullet also supplies the social description. Delete every unused section and placeholder.
3. Run `npm ci` on a clean checkout, then `npm test` and `node local.mjs`. Review [the local page](http://127.0.0.1:4176/patches/) and the footer on a phone-sized screen. A clean `node release.mjs` build writes static pages to a new `release/` directory.

For a short example, see [v0.1.1](patch-v0.1.1.md). For a worked example with real evidence, see [v0.6.0](patch-v0.6.0.md).

## When the change merits a closer look

- Use `##` for a visible section. Use `###` for an optional explanation. It stays folded until the next heading or end of file. Keep the practical takeaway visible. Each paragraph is a separate block. Bold text uses double asterisks.
- Put one image on its own line or put two on consecutive lines for a comparison. Use the caption format `Label | Reading or effect`. Use short lowercase names like `patch-upgrade-after.webp` in the repository root. JPG, PNG, WebP and GIF are supported. GIFs open only on request. Static image pairs stack on phones. The build limits each file to 750 KB.
- Use pipe tables with a header and separator. Keep the columns short. Explain sample size, counter precision, fixed settings, what changed and what the evidence cannot tell us. Keep a link to reproducible engineering work where available. We do not render arbitrary HTML or external embeds.
- Only include material cleared for public viewing. Extract the smallest useful frame and check the whole exported file, including metadata. Never commit raw recordings, player exports, private reports, contact details, credentials or unrelated account balances. Files in a public repository can be read even if the site never links to them.
- A share URL looks like `/patches/v0.6.0/`. Metadata is in the static HTML. To use a custom card, add a 1200 × 630 PNG named `patch-vX.Y.Z.png`. Otherwise the generic IOM Tools card is used. Verify the actual embed after an approved release.
- The small unread dot uses `iom-tools:patch-read` in this browser. Reading an older note never marks the latest patch read. A failed load leaves the indicator in place. There is no tracking request.
- Send the owner a private preview, exact release scope and public media list. Wait for explicit release approval before publishing a model or patch. GitHub main deploys to Cloudflare Pages automatically.

## Version numbers

Use 0 for beta and 1 for the first stable release. Change the middle number for a new simulation engine family. Use the final number for revisions within that family. The first release of the 0.7 engine is v0.7.2. The earlier v0.7.0 and v0.7.1 interfaces still ran v0.6.2 combat.

For each MP4, supply a matching -before.webp poster in the same note. Use silent H.264 clips with controls and a visible description. Keep every file below 750 KB.
