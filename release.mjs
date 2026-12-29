import { changelogPage } from './changelog.mjs'
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs'
import { toolkitVersion } from './community-rules.js'
const out = process.argv[2] || 'release'
if(existsSync(out)) throw new Error('Choose an empty, new destination')
mkdirSync(out,{recursive:true})
// Explicit whitelist for the upload. No private bootstrap, fixture, report or save file.
const files = 'compare.css compare.js field-check.js share-sample.js changelog.html model-guide.js stage-odds.js baselines.js rotation.js route-view.js joint.js import-worker.js upgrade-reader.js corrections.js review-ui.js admin.html admin.css admin.js accuracy.js replay.js community-rules.js community.js community.css thanks.html paste.js intake.css intake.js guide-stats.webp guide-cards.webp guide-before.webp guide-after.webp 404.html NOTICE.txt _headers _routes.json app.js beta.css cavern.svg costs.js editor.js engine.js icons.js index.html infer.js pilot-data.js pilot-read.js pilot.css pilot.html pilot.js plan-view.js planner.css planner.js player.js profile.js projections.js random.js results.css saved.js scan.js scoring.js search.js settings.js setup.js style.css submission.js tables.js worker.js'
for (const file of files.split(' ')) {
  const path=file
  const content=file==='changelog.html' ? changelogPage() : readFileSync(path,'utf8')
  if(/owner-profile|chatgpt\.site|saudkw|10006095|data:image\/(?:png|jpeg|webp)|\/workspace\//i.test(content)) throw new Error('Unexpected content in '+file)
  // Refresh the whole module graph together when the beta version changes.
  if (/\.(html|js)$/.test(file)) {
    const tagged = content.replace(/(['"])(\.?\/[a-z0-9-]+\.(?:js|css))\1/gi,
      (_, quote, asset) => quote + asset + '?v=' + toolkitVersion + quote)
    writeFileSync(out+'/'+file,tagged)
  } else copyFileSync(path,out+'/'+file)
}
// Source labels in the bundled Worker preserve the same output as the standalone beta.
// This project only uses named local imports. Flatten our fixed list for Pages.
const source=['dist/tables','dist/player','dist/profile','dist/scan','dist/pilot-read','dist/pilot-data','dist/submission','dist/community-rules','dist/corrections','functions/api/community-db','functions/api/owner-api','functions/api/samples']
const body=source.map(name=>{
  const js=readFileSync(name.split('/').pop()+'.js','utf8').replace(/^import \{[^}]*\} from '[^']+';?$/gm,'').replace(/^export /gm,'')
  if (/^import /m.test(js)) throw Error('Unexpected module syntax')
  return '// '+name+'\n'+js
}).join('\n;\n')
const worker=body+`
export default {
  fetch(request,env) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/api/')) return onRequest({request,env})
    return env.ASSETS.fetch(request)
  }
}
`
writeFileSync(out+'/_worker.js',worker)
