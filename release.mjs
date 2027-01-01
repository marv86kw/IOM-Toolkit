import { writePatches } from './patches.mjs'
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs'
import { toolkitVersion } from './community-rules.js'
const out = process.argv[2] || 'release'
if(existsSync(out)) throw new Error('Choose an empty, new destination')
mkdirSync(out,{recursive:true})
// Explicit whitelist for the upload. No private bootstrap, fixture, report or save file.
const files = 'crop-rules.js crop-ui.js blend.css dino.css dino-view.js dino-worker.js dino.js dev.js lab-core.js lab-worker.js lab-ui.js lab.css external.js experiment.css experiment.js experiment-ui.js experiment-worker.js engine-051.js engine-061.js engine-062.js engine-072.js player-072.js model-study-072.html model-study.html model-benchmark.json player-051.js compare.css game-frame.js run-range.js diagnostics.js compare.js field-check.js share-sample.js patches.js patches.css model-guide.js stage-odds.js baselines.js rotation.js route-view.js joint.js import-worker.js upgrade-reader.js corrections.js review-ui.js admin.html admin.css admin.js accuracy.js replay.js community-rules.js community.js community.css thanks.css thanks.js thanks.html paste.js intake.css intake.js guide-stats.webp guide-cards.webp guide-infernal.webp guide-chests.webp guide-before.webp guide-after.webp 404.html NOTICE.txt _headers _routes.json app.js beta.css cavern.svg costs.js editor.js engine.js icons.js index.html infer.js pilot-data.js pilot-read.js pilot.css pilot.html pilot.js plan-view.js planner.css planner.js player.js profile.js projections.js random.js results.css saved.js scan.js scoring.js search.js settings.js setup.js style.css submission.js tables.js worker.js'
for (const file of files.split(' ')) {
  const path=file
  const content=readFileSync(path,'utf8')
  if(/owner-profile|chatgpt\.site|saudkw|10006095|data:image\/(?:png|jpeg|webp)|\/workspace\//i.test(content)) throw new Error('Unexpected content in '+file)
  // Refresh the whole module graph together when the beta version changes.
  if (/\.(html|js)$/.test(file)) {
    const tagged = content.replace(/(['"])(\.?\/[a-z0-9-]+\.(?:js|css))\1/gi,
      (_, quote, asset) => quote + asset + '?v=' + toolkitVersion + (/^(admin|community|community-rules|share-sample|thanks)\./.test(asset.replace(/^\.\//, '')) ? '-credits1' : /^(admin|dev|lab-|external|engine-051)/.test(file) ? '-dev2' : '') + quote)
    writeFileSync(out+'/'+file,tagged)
  } else copyFileSync(path,out+'/'+file)
}
copyFileSync(out+'/admin.html',out+'/dev.html')
writePatches(out)
// Preserve the four previously reviewed crops in the archived study.
const study = out+'/model-study-072.html'
let paper = readFileSync(study,'utf8')
for (const stem of ['rare-before','rare-after','legendary-before','legendary-after']) {
  const path = '/patches/images/'+stem+'.webp'
  if (!paper.includes(path)) throw Error('Missing figure '+stem)
  paper = paper.replaceAll(path,'data:image/webp;base64,'+readFileSync(out+path).toString('base64'))
}
writeFileSync(study,paper)
// Use separate attachment URLs to bypass Pages' clean-HTML redirects.
for (const [slug,version] of [['model-study-072','v0.7.2'],['model-study','v0.8.0']]) {
  copyFileSync(out+'/'+slug+'.html',out+'/'+slug+'.dat')
  writeFileSync(out+'/_headers', `
/${slug}.dat
  Content-Type: application/octet-stream
  Content-Disposition: attachment; filename="IOM-${version}.html"
`, {flag:'a'})
}
// Use the same module graph as local tests, including the WebAuthn verifier.
import {build} from 'esbuild'
await build({
  stdin:{ contents:`
    import {onRequest} from './samples.js'
    export default {
      fetch(request,env) {
        const path = new URL(request.url).pathname
        if (path.startsWith('/api/')) return onRequest({request,env})
        return env.ASSETS.fetch(request)
      }
    }`,resolveDir:process.cwd(),sourcefile:'worker-entry.js'},
  outfile:out+'/_worker.js',bundle:true,format:'esm',platform:'browser',
  target:'es2022',minify:true,legalComments:'eof',
})
