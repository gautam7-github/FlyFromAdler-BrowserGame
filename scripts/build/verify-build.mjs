import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Script } from 'node:vm'
import assert from 'node:assert/strict'

const build = resolve('dist')
const files = readdirSync(build, {recursive:true,withFileTypes:true})
  .filter((x) => x.isFile())
  .map((x) => join(x.parentPath, x.name))
const size = files.reduce((total, path) => total + gzipSync(readFileSync(path)).length, 0)
for (const page of ['index.html', 'features.html', 'how-to-play.html', 'privacy.html', 'architecture.html', 'build-airport.html']) {
  const entry = readFileSync(join(build, page), 'utf8')
  assert.match(entry, /<div id="root"/, 'Missing root div in ' + page)
  assert.match(entry, /<script[^>]+type="module"[^>]+src="\.\/assets\//, 'Missing bundled module script in ' + page)
  assert.doesNotMatch(entry, /src="\/src\//, 'Unbundled /src/ script in ' + page)
  if (page !== 'index.html') {
    assert.doesNotMatch(entry, /rapier-physics|model-engine|view-canvas|svg-assets/, 'Heavy game chunk leaked into ' + page)
  }
  for (const [, url] of entry.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) {
    assert(existsSync(resolve(build, url)), 'Unresolved asset in ' + page + ': ' + url)
  }
}
const worker = readFileSync(join(build,'sw.js'),'utf8')
new Script(worker)
assert.doesNotMatch(worker, /__PRE_CACHE__|__BUILD__/)
assert.match(worker,/cache\.addAll\(files\)/)
const precache = JSON.parse(/const files = (\[[^;]*\]);/.exec(worker)[1])
const isLazyMedia = (url) => url.startsWith('./diagrams/') || url.startsWith('./guide/')
for (const path of files) {
  const url = './' + relative(build,path).replaceAll('\\','/')
  if (url === './sw.js') continue
  if (isLazyMedia(url)) {
    assert(!precache.includes(url), 'Lazy media asset should not be eagerly precached: ' + url)
  } else {
    assert(precache.includes(url), 'Asset omitted from offline precache: ' + url)
  }
}
assert.match(worker, /diagrams\//, 'Missing lazy runtime cache handler for diagrams/')
assert.match(worker, /guide\//, 'Missing lazy runtime cache handler for guide/')
const manifest = JSON.parse(readFileSync(join(build,'manifest.webmanifest'),'utf8'))
assert.equal(manifest.start_url,'./')
for (const icon of manifest.icons) assert(existsSync(resolve(build,icon.src)))
assert(size < 2_500_000, 'Compressed build is ' + size + ' bytes')
console.log(files.length + ' deployable files, ' + size.toLocaleString('en') + ' bytes total gzip, offline precache verified.')
