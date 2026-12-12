// CoinGecko attribution (v1.4 audit): every screen or panel that renders CoinGecko data also renders
// <PoweredByCoinGecko />, which uses the attribution guide's exact wording and link.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const walk = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []))

// sources of CoinGecko data in the UI: live prices, onchain pools/tokens, the guard (CoinGecko-scored)
const DATA = /@\/hooks\/use-prices|@\/lib\/coingecko'|getTopPools|guardPayment|guardBatch|GuardDecision|TokenRecommendations\b/
// components that only feed a parent which renders the attribution right next to them
const FED_BY_PARENT = new Set(['components/rate-alert-watcher.tsx'])

test('every UI file that shows CoinGecko data renders the attribution', () => {
  const files = [...walk('app'), ...walk('components')].map((f) => f.split(path.sep).join('/'))
  const showing = files.filter((f) => DATA.test(read(f)) && !FED_BY_PARENT.has(f) && f !== 'components/ui/index.tsx')
  assert.ok(showing.length >= 9, `expected the data screens to be found, got ${showing.join(', ')}`)
  const missing = showing.filter((f) => !/<PoweredByCoinGecko\b/.test(read(f)))
  assert.deepEqual(missing, [], `no CoinGecko attribution in: ${missing.join(', ')}`)
})

test('the attribution uses the guide wording and links to coingecko.com/en/api/', () => {
  const config = read('constants/app-config.ts')
  assert.match(config, /coingeckoLabel = 'Powered by CoinGecko API'/)
  assert.match(config, /coingeckoUrl = 'https:\/\/www\.coingecko\.com\/en\/api\/\?utm_source=dallopay-seeker&utm_medium=referral'/)
  const ui = read('components/ui/index.tsx')
  assert.match(ui, /export function PoweredByCoinGecko[\s\S]*AppConfig\.coingeckoLabel[\s\S]*AppConfig\.coingeckoUrl/)
  assert.doesNotMatch(ui, /partner|endorsed/i)
})

test('the rate alert notification, which carries a CoinGecko price, names the source', () => {
  assert.match(read('lib/notify.ts'), /pay with anything at this rate\. Powered by CoinGecko API/)
})
