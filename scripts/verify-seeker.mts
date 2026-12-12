// node --experimental-strip-types scripts/verify-seeker.mts [out.txt]
//
// Seeker bonus checklist against live data (read-only: no key, no signature, nothing sent):
//   1. Seeker Genesis Token: the app's own on-device rule (lib/sgt.ts) on a real SGT holder and on a
//      non-holder, plus the Worker's read-only /seeker/sgt.
//   2. SKR: CoinGecko price through the proxy, the Rug-Pull Circuit Breaker on the SKR mint, and a live
//      .skr name resolution (lib/domains.ts).
//   3. Pay-With-Anything v1.4 ranking on a real wallet's mainnet holdings (lib/token-ranking.ts).
//   4. Solana dApp Store package: publishing/check.mjs and the release version in publishing/config.yaml.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { readSgtMints, MAINNET_RPCS } from '../lib/sgt.ts'
import { resolveDomain } from '../lib/domains.ts'
import { isFungible, mergeHoldings, rankTokens, type Holding } from '../lib/token-ranking.ts'

const PROXY = (process.env.EXPO_PUBLIC_PROXY_URL || 'https://dallopay-seeker-proxy.nanna5934.workers.dev').replace(
  /\/$/,
  '',
)
const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const WSOL = 'So11111111111111111111111111111111111111112'
// a public mainnet address that received an SGT (found from the SGT group's recent transactions, 2026-12-12)
const SGT_HOLDER = process.env.SGT_HOLDER || '3P11AssJLkn7MJvMV5ovCKbmY8WzXgnLohwYVdTBPf8G'
const NON_HOLDER = '7xWpyaeUtWPA3SddcUeqkNZnRsSsfYQAuQDPCWidoPhb' // the devnet demo merchant
// another SGT recipient from the same list that holds several fungible SPL tokens (mainnet, public)
const RANK_WALLET = process.env.RANK_WALLET || 'Af6NWxt2y5eZnrvoHyduPwogGC4aYP81CHzp7VL4qMF9'
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))

const lines: string[] = []
let failed = 0
const log = (s = '') => (console.log(s), lines.push(s))
const check = (ok: boolean, msg: string) => {
  if (!ok) failed++
  log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`)
}
const getJson = async (url: string, init?: RequestInit) => {
  const r = await fetch(url, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'user-agent': 'dallopay-seeker-verify/1.4',
    },
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

log(`DalloPay Seeker v${pkg.version} - Seeker bonus verification`)
log(
  `run ${new Date().toISOString()} · proxy ${new URL(PROXY).host} · mainnet RPC ${MAINNET_RPCS.map((u) => new URL(u).host).join(', ')}`,
)
log()

log('1. Seeker Genesis Token (lib/sgt.ts, the rule of @solana-mobile/skr-genesis-token)')
try {
  const holder = await readSgtMints(SGT_HOLDER)
  check(
    holder.mints.length >= 1,
    `SGT holder ${SGT_HOLDER.slice(0, 6)}… → ${holder.mints.length} SGT (${holder.mints.map((m) => m.slice(0, 6) + '…').join(', ')}) via ${holder.rpc}`,
  )
} catch (e) {
  check(false, `SGT holder read failed: ${(e as Error).message}`)
}
await sleep(800)
try {
  const none = await readSgtMints(NON_HOLDER)
  check(none.mints.length === 0, `non-holder ${NON_HOLDER.slice(0, 6)}… → ${none.mints.length} SGT`)
} catch (e) {
  check(false, `non-holder read failed: ${(e as Error).message}`)
}
const sgt = await getJson(`${PROXY}/seeker/sgt?address=${SGT_HOLDER}`)
log(
  `info  Worker /seeker/sgt → HTTP ${sgt.status} ${sgt.status === 200 ? `isSeekerOwner=${sgt.body?.isSeekerOwner}` : `(${sgt.body?.error ?? '?'}: public mainnet nodes refuse Cloudflare egress without SOLANA_MAINNET_RPC_URL; the app then reads the SGT on the phone, step above)`}`,
)
log()

log('2. SKR')
const price = await getJson(`${PROXY}/cg/simple/price?ids=seeker&vs_currencies=usd,krw&include_24hr_change=true`)
check(
  price.status === 200 && typeof price.body?.seeker?.usd === 'number',
  `CoinGecko price for SKR ("seeker") → $${price.body?.seeker?.usd} · ₩${price.body?.seeker?.krw}`,
)
const skrGuard = await getJson(`${PROXY}/guard?mint=${SKR}&amount_usd=10`)
check(
  skrGuard.status === 200 && ['ALLOW', 'BLOCK'].includes(skrGuard.body?.verdict),
  `Circuit Breaker on SKR for $10 → ${skrGuard.body?.verdict} ${skrGuard.body?.score}/100 (≈ ${skrGuard.body?.tokenAmount?.toFixed?.(2) ?? '-'} SKR)`,
)
try {
  const r = await resolveDomain('lorena.skr')
  check(r.address === 'CFqKzghDTLaL6gnBtAyA5pDg6hLKtsVG4pTg9gkLNLR4', `lorena.skr resolves on mainnet → ${r.address}`)
} catch (e) {
  check(false, `lorena.skr resolution failed: ${(e as Error).message}`)
}
log()

log(
  `3. Pay-With-Anything v1.4 ranking on a real Seeker wallet (mainnet holdings of ${RANK_WALLET.slice(0, 6)}…, $10 bill)`,
)
const held: Holding[] = []
for (const programId of [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]) {
  await sleep(800)
  const r = await getJson(MAINNET_RPCS[0], {
    method: 'POST',
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [RANK_WALLET, { programId }, { encoding: 'jsonParsed' }],
    }),
  })
  for (const a of r.body?.result?.value ?? []) {
    const i = a.account.data.parsed.info
    if (!isFungible(i.tokenAmount.amount, i.tokenAmount.decimals) || !(Number(i.tokenAmount.uiAmountString) > 0))
      continue
    held.push({
      mint: i.mint,
      symbol: i.mint === USDC ? 'USDC' : i.mint === SKR ? 'SKR' : `${i.mint.slice(0, 4)}…`,
      amount: Number(i.tokenAmount.uiAmountString),
      decimals: i.tokenAmount.decimals,
      source: 'mainnet',
    })
  }
}
const picks: Holding[] = [
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', amount: 0, decimals: 0, source: 'none' },
  { mint: SKR, symbol: 'SKR', amount: 0, decimals: 0, source: 'none' },
  { mint: USDC, symbol: 'USDC', amount: 0, decimals: 0, source: 'none' },
]
// the app always lists SOL and USDC from the payment network first; here the USDC quick pick keeps that slot
const list = mergeHoldings([held.slice(0, 12 - picks.length), picks], 12)
log(`info  fungible SPL balances read: ${held.length}; ranked (with quick picks): ${list.length}`)
const t0 = Date.now()
const batch = await getJson(`${PROXY}/guard/batch`, {
  method: 'POST',
  body: JSON.stringify({ mints: list.map((h) => h.mint), amount_usd: 10 }),
})
let decisions: Record<string, any> = {}
if (batch.status === 200) {
  for (const d of batch.body.results) decisions[d.mint] = d
  log(`info  POST /guard/batch → ${batch.body.count} decisions in ${Date.now() - t0} ms`)
} else {
  const singles = await Promise.all(list.map((h) => getJson(`${PROXY}/guard?mint=${h.mint}&amount_usd=10`)))
  decisions = Object.fromEntries(list.map((h, i) => [h.mint, singles[i].status === 200 ? singles[i].body : undefined]))
  log(
    `info  POST /guard/batch → HTTP ${batch.status} (Worker not redeployed yet); the app's fallback: ${list.length} parallel GET /guard in ${Date.now() - t0} ms`,
  )
}
const ranked = rankTokens(list, decisions, 10)
for (const r of ranked) {
  log(
    `      ${r.recommended ? '★' : ' '} ${r.grade.padEnd(7)} ${String(r.score ?? '-').padStart(3)}  ${r.symbol.padEnd(6)} ${r.source.padEnd(7)} held ${r.amount.toLocaleString('en-US', { maximumFractionDigits: 4 }).padStart(14)}  need ${r.needed !== null ? r.needed.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '-'}${r.covers ? '' : r.source === 'none' ? '' : '  (not enough)'}`,
  )
}
check(
  ranked.length === list.length &&
    ranked.every(
      (r, i) =>
        i === 0 ||
        ['SAFE', 'CAUTION', 'BLOCK'].indexOf(ranked[i - 1].grade) <= ['SAFE', 'CAUTION', 'BLOCK'].indexOf(r.grade),
    ),
  'list sorted SAFE → CAUTION → BLOCK',
)
check(
  ranked.filter((r) => r.recommended).every((r) => r.grade !== 'BLOCK' && r.covers),
  'recommendation (if any) is not BLOCK and covers the bill',
)
check(
  ranked.filter((r) => r.grade === 'BLOCK').every((r) => r.needed === null),
  'BLOCK rows carry no pay amount (USDC safe route only)',
)
const usdcRow = ranked.find((r) => r.mint === USDC)
check(!!usdcRow && usdcRow.grade !== 'BLOCK', `USDC grades ${usdcRow?.grade} (the safe route stays payable)`)
log()

log('4. Solana dApp Store package')
try {
  const out = execFileSync(process.execPath, ['publishing/check.mjs'], { encoding: 'utf8' })
  for (const l of out.trim().split('\n')) log(`      ${l}`)
  check(true, 'publishing/check.mjs passes')
} catch (e) {
  log(String((e as { stdout?: string }).stdout ?? e))
  check(false, 'publishing/check.mjs')
}
const cfg = fs.readFileSync('publishing/config.yaml', 'utf8')
const app = JSON.parse(fs.readFileSync('app.json', 'utf8')).expo
check(new RegExp(`^\\s+version: ${pkg.version}\\b`, 'm').test(cfg), `config.yaml release version = ${pkg.version}`)
check(
  new RegExp(`version_code: ${app.android.versionCode}\\b`).test(cfg),
  `config.yaml version_code = app.json versionCode (${app.android.versionCode})`,
)
check(
  cfg.includes(`/releases/download/v${pkg.version}/dallopay-seeker.apk`),
  `install file points at the v${pkg.version} release APK`,
)
check(app.version === pkg.version, `app.json version = package.json (${app.version})`)
log()
log(failed ? `${failed} check(s) FAILED` : 'all checks passed')
if (process.argv[2]) fs.writeFileSync(process.argv[2], lines.join('\n') + '\n')
process.exit(failed ? 1 : 0)
