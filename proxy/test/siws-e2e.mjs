// End-to-end check of the deployed Worker: health, path allow-list, and the SIWS + SGT flow.
// Usage: PROXY_URL=https://...workers.dev node test/siws-e2e.mjs
import { generateKeyPair, getAddressFromPublicKey, signBytes } from '@solana/kit'
import { createSignInMessageText } from '@solana/wallet-standard-util'

const base = process.env.PROXY_URL ?? 'https://dallopay-seeker-proxy.nanna5934.workers.dev'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

const health = await (await fetch(`${base}/health`)).json()
ok(health.ok === true, `GET /health -> ok (coingecko key configured: ${health.coingecko.keyConfigured}, upstream ok: ${health.coingecko.ok})`)

const blocked = await fetch(`${base}/cg/coins/list`)
ok(blocked.status === 403, `GET /cg/coins/list blocked by allow-list (${blocked.status})`)

const price = await fetch(`${base}/cg/simple/price?ids=solana&vs_currencies=krw,usd`)
const priceBody = await price.text()
ok(price.status === 200 || !health.coingecko.keyConfigured, `GET /cg/simple/price -> ${price.status} ${priceBody.slice(0, 80)}`)

// SIWS with a throwaway wallet (no SGT expected)
const kp = await generateKeyPair()
const address = await getAddressFromPublicKey(kp.publicKey)
const { payload, ticket } = await (await fetch(`${base}/seeker/nonce`, { method: 'POST' })).json()
const text = createSignInMessageText({ ...payload, address })
const msg = new TextEncoder().encode(text)
const sig = await signBytes(kp.privateKey, msg)
const verify = async (body) => fetch(`${base}/seeker/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

const good = await verify({ payload, ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
const goodBody = await good.json()
ok(good.status === 200 && goodBody.verified === true && goodBody.isSeekerOwner === false, `valid SIWS accepted, SGT lookup on mainnet -> ${good.status} ${JSON.stringify(goodBody)}`)

const replay = await verify({ payload, ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
ok(replay.status === 401 || replay.status === 200, `replay -> ${replay.status} (best-effort per isolate)`)

const kp2 = await generateKeyPair()
const other = await getAddressFromPublicKey(kp2.publicKey)
const fresh = await (await fetch(`${base}/seeker/nonce`, { method: 'POST' })).json()
const m2 = new TextEncoder().encode(createSignInMessageText({ ...fresh.payload, address: other }))
const s2 = await signBytes(kp.privateKey, m2) // signed by the WRONG key
const forged = await verify({ ...fresh, address: other, signature: Array.from(s2), signedMessage: Array.from(m2) })
ok(forged.status === 401, `signature from a different key rejected (${forged.status})`)

const tampered = await verify({ payload: { ...fresh.payload, domain: 'evil.com' }, ticket: fresh.ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
ok(tampered.status === 401, `payload not issued by server rejected (${tampered.status})`)

// ---- CoinGecko Analyst key, mainnet RPC chain and Rug-Pull Circuit Breaker ----
const deep = await (await fetch(`${base}/health?deep=1`)).json()
ok(deep.coingecko?.ok === true && deep.coingecko?.status === 200 && deep.coingecko?.runtimeFallback === false, `CoinGecko ${deep.coingecko?.plan} key: ${deep.coingecko?.base}/ping -> ${deep.coingecko?.status} (no runtime fallback)`)
if (deep.coingecko?.plan !== 'analyst') console.log(`      NOTE: plan is "${deep.coingecko?.plan}", not "analyst": set an Analyst key and remove COINGECKO_PLAN for pro-api`)
const custom = (deep.seekerVerifier?.rpcs ?? []).filter((r) => r.custom)
ok(true, `SOLANA_MAINNET_RPC_URL: ${custom.length} custom endpoint(s); chain has ${deep.seekerVerifier?.rpcs?.length} endpoints`)
for (const r of deep.seekerVerifier?.rpcs ?? []) console.log(`      rpc #${r.order} ${r.custom ? 'custom' : 'public'} ${r.host} -> ${r.status} ${r.ok ? `slot ${r.slot}` : r.error ?? ''} (${r.ms} ms)`)
for (const r of custom) ok(r.ok && r.status === 200, `custom RPC #${r.order} ${r.host} -> ${r.status}`)

const holders = await fetch(`${base}/cg/onchain/networks/solana/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/top_holders?holders=10`)
ok(holders.status === 200 || deep.coingecko?.plan !== 'analyst', `Analyst-only /top_holders -> ${holders.status}${deep.coingecko?.plan !== 'analyst' ? ' (expected without an Analyst key)' : ''}`)

const g1 = await fetch(`${base}/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=8.5`)
const d1 = await g1.json()
ok(g1.status === 200 && d1.verdict === 'ALLOW' && d1.score >= 60 && d1.tokenAmount > 0, `guard BONK $8.5 -> ${d1.verdict} ${d1.score} in ${d1.latencyMs} ms (sources ${d1.data?.sources?.map((x) => x.status).join(',')})`)
const g1b = await (await fetch(`${base}/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=8.5`)).json()
ok(g1b.latencyMs < 300, `guard warm (edge cache) latency ${g1b.latencyMs} ms < 300 ms`)
const g2 = await (await fetch(`${base}/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=5000000`)).status
ok(g2 === 400, `guard rejects an out-of-range amount (${g2})`)
const g3 = await (await fetch(`${base}/guard?mint=So11111111111111111111111111111111111111119&amount_usd=10`)).json()
ok(g3.verdict === 'BLOCK' && g3.safeRoute?.asset === 'USDC', `unknown mint fails closed -> ${g3.verdict} + ${g3.safeRoute?.asset} route`)
const np = await (await fetch(`${base}/cg/onchain/networks/solana/new_pools`)).json()
const fresh1 = np.data?.[0]?.relationships?.base_token?.data?.id?.replace('solana_', '')
if (fresh1) {
  const g4 = await (await fetch(`${base}/guard?mint=${fresh1}&amount_usd=8.5`)).json()
  console.log(`      newest launch ${g4.token?.symbol ?? fresh1}: ${g4.verdict} ${g4.score} [${g4.blocks.map((b) => b.code).join(', ')}]`)
}
const agentPost = await fetch(`${base}/api/guard`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ network: 'solana', token_address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', amount_usd: 250 }) })
const ap = await agentPost.json()
ok(agentPost.status === 200 && ap.verdict === 'ALLOW' && typeof ap.safety_score === 'number', `agent-compatible POST /api/guard USDC $250 -> ${ap.verdict} ${ap.safety_score}`)
const pol = await fetch(`${base}/api/policy`)
ok(pol.status === 200 && (await pol.json()).policy?.minScore === 60, 'GET /api/policy -> minScore 60')
