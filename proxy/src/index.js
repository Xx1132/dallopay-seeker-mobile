/**
 * DalloPay Seeker — CoinGecko proxy + Seeker Genesis Token verifier (Cloudflare Worker)
 *
 * The CoinGecko API key lives ONLY here, as a Worker secret (`wrangler secret put COINGECKO_API_KEY`).
 * The mobile app never sees it: the APK only knows this Worker's public URL.
 *
 * Routes
 *   GET  /health                         -> proxy + upstream CoinGecko /ping status
 *   GET  /cg/<allow-listed path>?query   -> forwarded to CoinGecko with the key attached, edge-cached
 *   GET  /guard?mint=&amount_usd=        -> Rug-Pull Circuit Breaker: ALLOW (score >= 60) or BLOCK + USDC route
 *   POST /guard/batch {mints, amount_usd} -> the same check for up to 12 mints in parallel (wallet ranking)
 *   GET  /api/risk?network=solana&token_address=&amount_usd=   (dallopay-coingecko-agent compatible)
 *   POST /api/guard {network, token_address, amount_usd, recipient?} (dallopay-coingecko-agent compatible)
 *   GET  /api/policy                     -> thresholds, data source, integration points
 *   POST /seeker/nonce                   -> issues a server-pinned SIWS payload (HMAC-signed, 5 min TTL)
 *   POST /seeker/verify                  -> verifies the SIWS signature, then checks the wallet for a
 *                                           Seeker Genesis Token on mainnet (SGT holders = VIP tier)
 *   GET  /seeker/sgt?address=            -> read-only SGT lookup for any address (no signature, no VIP)
 *   GET  /settle/quote?input=&usdc=&vip= -> Jupiter ExactOut quote: <input token> -> exact merchant USDC
 *   POST /settle/build                   -> one mainnet v0 tx (Jupiter swap + exact USDC transfer with a
 *                                           Solana Pay reference + fee leg + memo), dry-run simulated
 */
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address as toAddress, createSolanaRpc, getBase58Encoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'
import { GUARD_POLICY, assessToken, snapshotFrom } from './guard.js'
import { FEE_POLICY, settleBuild, settleQuote } from './settle.js'

const ALLOWED = [
  // Simple Price — fiat <-> SOL/USDC conversion
  { re: /^simple\/price$/, ttl: 20 },
  { re: /^simple\/supported_vs_currencies$/, ttl: 3600 },
  // Onchain (GeckoTerminal) — any SPL token on the `solana` network
  { re: /^onchain\/simple\/networks\/solana\/token_price\/[1-9A-HJ-NP-Za-km-z,]{32,500}$/, ttl: 20 },
  { re: /^onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/, ttl: 30 },
  { re: /^onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/info$/, ttl: 300 },
  { re: /^onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/pools$/, ttl: 60 },
  { re: /^onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/top_holders$/, ttl: 300 },
  { re: /^onchain\/networks\/solana\/trending_pools$/, ttl: 120 },
  { re: /^onchain\/networks\/solana\/new_pools$/, ttl: 60 },
  { re: /^search\/trending$/, ttl: 300 },
]

const ALLOWED_QUERY = new Set([
  'ids',
  'vs_currencies',
  'include_24hr_change',
  'include_market_cap',
  'include_24hr_vol',
  'include_last_updated_at',
  'precision',
  'include',
  'page',
  'sort',
  'holders',
  'include_pnl_details',
  'include_market_cap',
  'mcap_fdv_fallback',
  'duration',
])

const SIWS_TTL_MS = 5 * 60 * 1000
// Keyless public mainnet endpoints, tried in order after SOLANA_MAINNET_RPC_URL.
// Many of them throttle or block datacenter IPs (Cloudflare egress included), so a
// dedicated endpoint (Helius / QuickNode / Alchemy free tier) set as a secret is the
// production path; these keep the check alive whenever a public node does answer.
const MAINNET_FALLBACK_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://api.mainnet.solana.com',
  'https://solana-rpc.publicnode.com',
  'https://endpoints.omniatech.io/v1/sol/mainnet/public',
]
const RPC_TIMEOUT_MS = 8000

/** SOLANA_MAINNET_RPC_URL may hold one URL or a comma-separated list. */
function mainnetRpcChain(env) {
  const own = String(env.SOLANA_MAINNET_RPC_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set([...own, ...MAINNET_FALLBACK_RPCS])]
}
const usedNonces = new Map() // best-effort replay guard per isolate (HMAC + expiry is the hard guard)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }))

    try {
      if (url.pathname === '/' || url.pathname === '/health') return cors(await health(env, url.searchParams.get('deep') === '1'))
      if (url.pathname.startsWith('/cg/') && request.method === 'GET') {
        return cors(await proxyCoinGecko(url, env, ctx))
      }
      if (url.pathname === '/guard' && request.method === 'GET') {
        return cors(await guardRoute(env, ctx, url.searchParams.get('mint'), url.searchParams.get('amount_usd'), url.searchParams.get('network')))
      }
      if (url.pathname === '/guard/batch' && request.method === 'POST') {
        return cors(await guardBatchRoute(env, ctx, await request.json().catch(() => null)))
      }
      if (url.pathname === '/api/risk' && request.method === 'GET') {
        const q = url.searchParams
        return cors(await guardRoute(env, ctx, q.get('token_address'), q.get('amount_usd'), q.get('network')))
      }
      if (url.pathname === '/api/guard' && request.method === 'POST') {
        const b = await request.json().catch(() => null)
        if (!b) return cors(json({ error: 'bad_json' }, 400))
        return cors(await guardRoute(env, ctx, b.token_address ?? b.mint, b.amount_usd, b.network, b.recipient))
      }
      if (url.pathname === '/api/policy') return cors(policy(env))
      if (url.pathname === '/seeker/nonce' && request.method === 'POST') return cors(await issueNonce(env))
      if (url.pathname === '/seeker/verify' && request.method === 'POST') {
        return cors(await verifySeeker(request, env))
      }
      if (url.pathname === '/seeker/sgt' && request.method === 'GET') return cors(await sgtLookup(url.searchParams.get('address'), env))
      if (url.pathname === '/settle/quote' && request.method === 'GET') {
        const r = await settleQuote(url.searchParams)
        return cors(json(r.body, r.status))
      }
      if (url.pathname === '/settle/build' && request.method === 'POST') {
        const b = await request.json().catch(() => null)
        if (!b) return cors(json({ error: 'bad_json' }, 400))
        const r = await settleBuild(b, env, mainnetRpcChain(env))
        return cors(json(r.body, r.status))
      }
      return cors(json({ error: 'not_found' }, 404))
    } catch (err) {
      return cors(json({ error: err?.status ? 'upstream' : 'internal', message: String(err?.message ?? err) }, err?.status ?? 500))
    }
  },
}

// One CoinGecko plan per deployment, chosen explicitly with COINGECKO_PLAN (default "analyst" =
// pro-api.coingecko.com). There is NO runtime fallback between plans: if the configured key is
// missing or rejected, the proxy returns the error (503 / upstream status) and the Circuit Breaker
// fails closed (BLOCK). It never silently downgrades to a free endpoint.
const CG_PLANS = {
  analyst: { base: 'https://pro-api.coingecko.com/api/v3', header: 'x-cg-pro-api-key' },
  demo: { base: 'https://api.coingecko.com/api/v3', header: 'x-cg-demo-api-key' },
}
function cgPlan(env) {
  const name = String(env.COINGECKO_PLAN || 'analyst').toLowerCase() === 'demo' ? 'demo' : 'analyst'
  return { name, ...CG_PLANS[name] }
}

/** Probe every mainnet RPC in the chain with getSlot. Reports the host only: URLs may carry API keys. */
async function probeRpcs(env) {
  return Promise.all(
    mainnetRpcChain(env).map(async (endpoint, i) => {
      const t = Date.now()
      const host = new URL(endpoint).host
      try {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot' }),
          signal: AbortSignal.timeout(5000),
        })
        const b = await r.json().catch(() => null)
        return { order: i + 1, host, custom: i < String(env.SOLANA_MAINNET_RPC_URL || '').split(',').filter((x) => x.trim()).length, status: r.status, ok: r.ok && typeof b?.result === 'number', slot: b?.result, ms: Date.now() - t }
      } catch (e) {
        return { order: i + 1, host, status: 'error', ok: false, error: String(e?.name ?? e), ms: Date.now() - t }
      }
    }),
  )
}

async function health(env, deep = false) {
  const started = Date.now()
  let upstream = { ok: false }
  const plan = cgPlan(env)
  if (env.COINGECKO_API_KEY) {
    const r = await fetch(`${plan.base}/ping`, { headers: { [plan.header]: env.COINGECKO_API_KEY, accept: 'application/json' } })
    upstream = { ok: r.ok, status: r.status, body: r.ok ? await r.json() : undefined }
  }
  return json({
    service: 'dallopay-seeker-proxy',
    ok: true,
    coingecko: { keyConfigured: Boolean(env.COINGECKO_API_KEY), plan: plan.name, base: plan.base, runtimeFallback: false, ...upstream },
    seekerVerifier: { mainnetRpc: env.SOLANA_MAINNET_RPC_URL ? 'custom' : 'public', rpcCount: mainnetRpcChain(env).length, ...(deep ? { rpcs: await probeRpcs(env) } : {}) },
    circuitBreaker: { minScore: GUARD_POLICY.minScore, failClosed: true, agent: env.GUARD_AGENT_URL ? 'linked' : 'off' },
    settlement: { swap: 'Jupiter ExactOut (lite-api.jup.ag)', settleIn: 'USDC', solanaPayReference: true, standardFeeBps: FEE_POLICY.standardBps, sgtVipFeeBps: FEE_POLICY.vipBps, dryRun: 'simulateTransaction (mainnet)' },
    latencyMs: Date.now() - started,
    time: new Date().toISOString(),
  })
}

async function proxyCoinGecko(url, env, ctx) {
  const path = url.pathname.slice(4)
  const rule = ALLOWED.find((r) => r.re.test(path))
  if (!rule) return json({ error: 'path_not_allowed', path }, 403)
  if (!env.COINGECKO_API_KEY) return json({ error: 'proxy_key_missing' }, 503)
  const params = new URLSearchParams()
  for (const [k, v] of url.searchParams) {
    if (ALLOWED_QUERY.has(k) && v.length < 300) params.set(k, v)
  }
  const { status, body, cache } = await cgCached(env, ctx, path, params, rule.ttl)
  return new Response(body, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${rule.ttl}`,
      'x-dallopay-cache': cache,
      'x-powered-by': 'CoinGecko API (https://www.coingecko.com/en/api)',
    },
  })
}

// Two cache layers: this isolate's memory (works everywhere, including *.workers.dev, where the
// Cache API is a no-op) and the colo's Cache API (shared across isolates on a custom domain).
const memCache = new Map()
const MEM_MAX = 400

/** One CoinGecko call with the key attached, cached for `ttl` seconds on success. */
async function cgCached(env, ctx, path, params = new URLSearchParams(), ttl = 30) {
  params.sort()
  const qs = params.toString()
  const memKey = `${path}?${qs}`
  const m = memCache.get(memKey)
  if (m && m.exp > Date.now()) return { status: m.status, body: m.body, cache: 'HIT-MEM' }
  const cache = caches.default
  const cacheKey = new Request(`https://cache.dallopay.local/${path}?${qs}`)
  const hit = await cache.match(cacheKey)
  if (hit) {
    const body = await hit.text()
    memPut(memKey, hit.status, body, ttl)
    return { status: hit.status, body, cache: 'HIT' }
  }
  const { base, header } = cgPlan(env)
  const upstream = await fetch(`${base}/${path}${qs ? `?${qs}` : ''}`, {
    headers: { [header]: env.COINGECKO_API_KEY, accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  })
  const body = await upstream.text()
  if (upstream.ok) {
    memPut(memKey, upstream.status, body, ttl)
    const stored = new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } })
    ctx.waitUntil(cache.put(cacheKey, stored))
  }
  return { status: upstream.status, body, cache: 'MISS' }
}

function memPut(key, status, body, ttl) {
  if (memCache.size >= MEM_MAX) memCache.delete(memCache.keys().next().value)
  memCache.set(key, { status, body, exp: Date.now() + ttl * 1000 })
}

/* ---------------- Rug-Pull Circuit Breaker ---------------- */

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

async function guardRoute(env, ctx, mint, amountRaw, network = 'solana', recipient) {
  if ((network ?? 'solana').toLowerCase() !== 'solana') return json({ error: 'unsupported_network', detail: 'This guard covers Solana SPL tokens.' }, 400)
  if (!mint || !SOLANA_MINT.test(mint)) return json({ error: 'invalid_token_address' }, 400)
  const amountUsd = parseAmount(amountRaw)
  if (amountUsd === null) return json({ error: 'invalid_amount' }, 400)
  return json(await guardDecision(env, ctx, mint, amountUsd, recipient))
}

const parseAmount = (raw) => {
  const usd = Math.round(Number(raw ?? 100) * 100) / 100
  return Number.isFinite(usd) && usd > 0 && usd <= 1_000_000 ? usd : null
}

const GUARD_BATCH_MAX = 12

/**
 * POST /guard/batch {mints: [...], amount_usd}: the wallet ranking (v1.4) asks about every token a wallet
 * holds for one bill. Same scorer, same fail-closed rule, run in parallel; CoinGecko calls share the
 * edge cache, so a mint asked twice costs one upstream call. At most GUARD_BATCH_MAX distinct mints.
 */
async function guardBatchRoute(env, ctx, body) {
  const started = Date.now()
  if (!body || !Array.isArray(body.mints)) return json({ error: 'bad_request', detail: 'Send {"mints": ["<spl mint>", ...], "amount_usd": <usd>}.' }, 400)
  if ((body.network ?? 'solana').toLowerCase() !== 'solana') return json({ error: 'unsupported_network' }, 400)
  const mints = [...new Set(body.mints.map((m) => String(m ?? '').trim()))]
  if (!mints.length) return json({ error: 'no_mints' }, 400)
  if (mints.length > GUARD_BATCH_MAX) return json({ error: 'too_many_mints', max: GUARD_BATCH_MAX }, 400)
  const bad = mints.filter((m) => !SOLANA_MINT.test(m))
  if (bad.length) return json({ error: 'invalid_token_address', invalid: bad }, 400)
  const amountUsd = parseAmount(body.amount_usd)
  if (amountUsd === null) return json({ error: 'invalid_amount' }, 400)
  const results = await Promise.all(mints.map((mint) => guardDecision(env, ctx, mint, amountUsd)))
  return json({
    agent: 'dallopay-seeker-circuit-breaker',
    amountUsd,
    count: results.length,
    results,
    data: { provider: 'CoinGecko API', attribution: 'Powered by CoinGecko API — https://www.coingecko.com/en/api', plan: cgPlan(env).name },
    latencyMs: Date.now() - started,
    decidedAt: new Date().toISOString(),
  })
}

async function guardDecision(env, ctx, mint, amountUsd, recipient) {
  const started = Date.now()
  let decision
  let sources = []
  if (!env.COINGECKO_API_KEY) {
    decision = assessToken(null, amountUsd)
    sources = [{ endpoint: 'coingecko', status: 'proxy_key_missing' }]
  } else {
    const base = `onchain/networks/solana/tokens/${mint}`
    const calls = [
      ['market', base, 30],
      ['info', `${base}/info`, 300],
      ['pools', `${base}/pools`, 60],
    ]
    // top_holders is Analyst-only; on another plan the scorer uses /info's holder distribution.
    if (cgPlan(env).name === 'analyst') calls.push(['holders', `${base}/top_holders`, 300])
    const settled = await Promise.allSettled(calls.map(([, path, ttl]) => cgCached(env, ctx, path, new URLSearchParams(path.endsWith('top_holders') ? { holders: '10' } : {}), ttl)))
    const raw = {}
    settled.forEach((r, i) => {
      const [key, path] = calls[i]
      const status = r.status === 'fulfilled' ? r.value.status : 'error'
      sources.push({ endpoint: `/${path.replace(mint, '{mint}')}`, status, cache: r.status === 'fulfilled' ? r.value.cache : undefined })
      if (r.status === 'fulfilled' && r.value.status === 200) {
        try {
          raw[key] = JSON.parse(r.value.body)
        } catch {}
      }
    })
    // Fail-closed: market + pools are required; info/holders only sharpen the score.
    decision = assessToken(raw.market && raw.pools ? snapshotFrom({ mint, ...raw }) : null, amountUsd)
  }

  // Optional second opinion from dallopay-coingecko-agent (GUARD_AGENT_URL). Either side can block.
  let agent = null
  if (env.GUARD_AGENT_URL) {
    try {
      const u = new URL('/api/risk', env.GUARD_AGENT_URL)
      u.search = new URLSearchParams({ network: 'solana', token_address: mint, amount_usd: String(amountUsd) }).toString()
      const r = await fetch(u, { signal: AbortSignal.timeout(1500), headers: { accept: 'application/json' } })
      const a = await r.json()
      agent = { verdict: a.verdict, safety_score: a.safety_score, blocks: a.blocks ?? [] }
      if (a.verdict === 'BLOCK' && decision.verdict === 'ALLOW') {
        decision.verdict = 'BLOCK'
        decision.blocks = [{ code: 'AGENT_BLOCK', detail: `dallopay-coingecko-agent blocked it (score ${a.safety_score}).` }, ...(a.blocks ?? [])]
        decision.safeRoute = { asset: GUARD_POLICY.safeRoute.asset, mint: GUARD_POLICY.safeRoute.mint, devnetMint: GUARD_POLICY.safeRoute.devnetMint, amount: amountUsd, message: `Pay $${amountUsd} in USDC instead.` }
        decision.tokenAmount = null
      }
    } catch (e) {
      agent = { error: String(e?.message ?? e) }
    }
  }

  return {
    agent: 'dallopay-seeker-circuit-breaker',
    mint,
    ...decision,
    payment: { network: 'solana', token_address: mint, amount_usd: amountUsd, recipient: recipient ?? null },
    deeplink: `dallopay://guard?mint=${mint}&amount_usd=${amountUsd}`,
    secondOpinion: agent,
    data: { provider: 'CoinGecko API', attribution: 'Powered by CoinGecko API — https://www.coingecko.com/en/api', plan: cgPlan(env).name, sources },
    latencyMs: Date.now() - started,
    decidedAt: new Date().toISOString(),
  }
}

function policy(env) {
  return json({
    policy: GUARD_POLICY,
    routes: {
      guard: 'GET /guard?mint=<spl mint>&amount_usd=<usd>',
      guardBatch: `POST /guard/batch {mints: [<spl mint>, ...up to ${GUARD_BATCH_MAX}], amount_usd}`,
      risk: 'GET /api/risk?network=solana&token_address=<mint>&amount_usd=<usd>',
      guardPost: 'POST /api/guard {network:"solana", token_address, amount_usd, recipient?}',
    },
    deeplinks: {
      pay: 'dallopay://pay?to=<merchant>&amount=<fiat>&currency=krw|usd&paywith=<spl mint>&label=&memo=',
      guard: 'dallopay://guard?mint=<spl mint>&amount_usd=<usd>',
    },
    secondOpinion: { service: 'dallopay-coingecko-agent', linked: Boolean(env.GUARD_AGENT_URL), contract: 'GET {GUARD_AGENT_URL}/api/risk -> {verdict, safety_score, blocks}' },
    data: { provider: 'CoinGecko API', attribution: 'https://www.coingecko.com/en/api', plan: cgPlan(env).name, runtimeFallback: false },
  })
}

/* ---------------- Seeker Genesis Token (SIWS + SGT check, server-side) ---------------- */

async function hmac(env, data) {
  const secret = env.SIWS_SECRET || 'dev-only-secret'
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function canonical(payload) {
  const keys = ['chainId', 'domain', 'expirationTime', 'issuedAt', 'nonce', 'statement', 'uri', 'version']
  return JSON.stringify(keys.map((k) => [k, payload[k]]))
}

async function issueNonce(env) {
  const issuedAt = new Date()
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const domain = env.SIWS_DOMAIN || 'dallopay.app'
  const payload = {
    chainId: 'solana:mainnet', // SGTs exist only on mainnet
    domain,
    expirationTime: new Date(issuedAt.getTime() + SIWS_TTL_MS).toISOString(),
    issuedAt: issuedAt.toISOString(),
    nonce,
    statement: 'Sign in to DalloPay to verify Seeker ownership',
    uri: `https://${domain}`,
    version: '1',
  }
  // Stateless: the server signs the exact payload it issued; the client must hand it back untouched.
  return json({ payload, ticket: await hmac(env, canonical(payload)) })
}

async function verifySeeker(request, env) {
  const body = await request.json().catch(() => null)
  if (!body) return json({ error: 'bad_json' }, 400)
  const { payload, ticket, address, signature, signedMessage } = body

  if (!payload || typeof ticket !== 'string') return json({ error: 'missing_payload' }, 400)
  if ((await hmac(env, canonical(payload))) !== ticket) return json({ error: 'payload_not_issued_by_server' }, 401)
  if (Date.parse(payload.expirationTime) < Date.now()) return json({ error: 'expired' }, 401)
  if (usedNonces.has(payload.nonce)) return json({ error: 'nonce_reused' }, 401)

  if (!Array.isArray(signature) || signature.length !== 64) return json({ error: 'malformed_signature' }, 400)
  if (!Array.isArray(signedMessage)) return json({ error: 'malformed_message' }, 400)
  if (typeof address !== 'string') return json({ error: 'malformed_address' }, 400)
  let publicKey
  try {
    publicKey = getBase58Encoder().encode(address)
  } catch {
    return json({ error: 'malformed_address' }, 400)
  }
  if (publicKey.length !== 32) return json({ error: 'malformed_address' }, 400)

  // Verifying key is derived from the address, never taken from the request body.
  const ok = verifySignIn(
    { ...payload, address },
    {
      account: { address, chains: [], features: [], publicKey },
      signature: new Uint8Array(signature),
      signedMessage: new Uint8Array(signedMessage),
    },
  )
  if (!ok) return json({ error: 'invalid_signature' }, 401)
  usedNonces.set(payload.nonce, Date.now())
  for (const [n, t] of usedNonces) if (Date.now() - t > SIWS_TTL_MS) usedNonces.delete(n)

  const { mints, lastErr } = await sgtMintsFor(address, env)
  // An RPC outage must not read as "you do not own a Seeker"
  if (!mints) return json({ verified: true, error: 'rpc_unavailable', message: String(lastErr?.message ?? lastErr) }, 503)
  return json({ verified: true, address, isSeekerOwner: mints.length > 0, sgtMints: mints, tier: mints.length ? 'SGT_VIP' : 'STANDARD', fees: FEE_POLICY })
}

/** Seeker Genesis Token mints held by `address` on mainnet: dedicated RPC first, public fallbacks after. */
async function sgtMintsFor(address, env) {
  let mints
  let lastErr
  let rpcHost
  outer: for (const endpoint of mainnetRpcChain(env)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const tokens = await getSeekerGenesisTokens(createSolanaRpc(endpoint), toAddress(address), {
          abortSignal: AbortSignal.timeout(RPC_TIMEOUT_MS),
        })
        mints = tokens.map((t) => String(t.mint))
        rpcHost = new URL(endpoint).host
        break outer
      } catch (e) {
        lastErr = e
        // one short retry when the node says "too many requests" (shared egress IPs)
        if (attempt === 0 && /429|Too%20Many|Too Many/i.test(String(e?.message ?? e) + JSON.stringify(e?.context ?? {}))) {
          await new Promise((r) => setTimeout(r, 600))
          continue
        }
        break
      }
    }
  }
  return { mints, lastErr, rpcHost }
}

/** Read-only lookup (no signature): shows whether an address holds an SGT. It never grants the VIP tier. */
async function sgtLookup(address, env) {
  let key
  try {
    key = getBase58Encoder().encode(String(address ?? ''))
  } catch {
    key = null
  }
  if (!key || key.length !== 32) return json({ error: 'malformed_address' }, 400)
  const { mints, lastErr, rpcHost } = await sgtMintsFor(address, env)
  if (!mints) return json({ error: 'rpc_unavailable', message: String(lastErr?.message ?? lastErr) }, 503)
  return json({ address, isSeekerOwner: mints.length > 0, sgtMints: mints, rpc: rpcHost, tier: mints.length ? 'SGT_VIP' : 'STANDARD', fees: FEE_POLICY, signatureVerified: false })
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function cors(res) {
  const r = new Response(res.body, res)
  r.headers.set('access-control-allow-origin', '*')
  r.headers.set('access-control-allow-methods', 'GET, POST, OPTIONS')
  r.headers.set('access-control-allow-headers', 'content-type')
  return r
}
