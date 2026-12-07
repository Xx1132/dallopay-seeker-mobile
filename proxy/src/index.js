/**
 * DalloPay Seeker — CoinGecko proxy + Seeker Genesis Token verifier (Cloudflare Worker)
 *
 * The CoinGecko API key lives ONLY here, as a Worker secret (`wrangler secret put COINGECKO_API_KEY`).
 * The mobile app never sees it: the APK only knows this Worker's public URL.
 *
 * Routes
 *   GET  /health                         -> proxy + upstream CoinGecko /ping status
 *   GET  /cg/<allow-listed path>?query   -> forwarded to CoinGecko with the key attached, edge-cached
 *   POST /seeker/nonce                   -> issues a server-pinned SIWS payload (HMAC-signed, 5 min TTL)
 *   POST /seeker/verify                  -> verifies the SIWS signature, then checks the wallet for a
 *                                           Seeker Genesis Token on mainnet
 */
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address as toAddress, createSolanaRpc, getBase58Encoder } from '@solana/kit'
import { verifySignIn } from '@solana/wallet-standard-util'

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
      if (url.pathname === '/' || url.pathname === '/health') return cors(await health(env))
      if (url.pathname.startsWith('/cg/') && request.method === 'GET') {
        return cors(await proxyCoinGecko(url, env, ctx))
      }
      if (url.pathname === '/seeker/nonce' && request.method === 'POST') return cors(await issueNonce(env))
      if (url.pathname === '/seeker/verify' && request.method === 'POST') {
        return cors(await verifySeeker(request, env))
      }
      return cors(json({ error: 'not_found' }, 404))
    } catch (err) {
      return cors(json({ error: 'internal', message: String(err?.message ?? err) }, 500))
    }
  },
}

function cgBase(env) {
  // Analyst/Pro keys use pro-api; a Demo key can be used by setting COINGECKO_TIER=demo
  return env.COINGECKO_TIER === 'demo'
    ? { base: 'https://api.coingecko.com/api/v3', header: 'x-cg-demo-api-key' }
    : { base: 'https://pro-api.coingecko.com/api/v3', header: 'x-cg-pro-api-key' }
}

async function health(env) {
  const started = Date.now()
  const { base, header } = cgBase(env)
  let upstream = { ok: false }
  if (env.COINGECKO_API_KEY) {
    const r = await fetch(`${base}/ping`, { headers: { [header]: env.COINGECKO_API_KEY, accept: 'application/json' } })
    upstream = { ok: r.ok, status: r.status, body: r.ok ? await r.json() : undefined }
  }
  return json({
    service: 'dallopay-seeker-proxy',
    ok: true,
    coingecko: { keyConfigured: Boolean(env.COINGECKO_API_KEY), tier: env.COINGECKO_TIER || 'pro', ...upstream },
    seekerVerifier: { mainnetRpc: Boolean(env.SOLANA_MAINNET_RPC_URL) ? 'custom' : 'public' },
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
  params.sort()
  const qs = params.toString()
  const { base, header } = cgBase(env)
  const upstreamUrl = `${base}/${path}${qs ? `?${qs}` : ''}`

  const cache = caches.default
  const cacheKey = new Request(`https://cache.dallopay.local/${path}?${qs}`)
  const hit = await cache.match(cacheKey)
  if (hit) {
    const r = new Response(hit.body, hit)
    r.headers.set('x-dallopay-cache', 'HIT')
    return r
  }

  const upstream = await fetch(upstreamUrl, {
    headers: { [header]: env.COINGECKO_API_KEY, accept: 'application/json' },
  })
  const body = await upstream.text()
  const res = new Response(body, {
    status: upstream.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${rule.ttl}`,
      'x-dallopay-cache': 'MISS',
      'x-powered-by': 'CoinGecko API (https://www.coingecko.com/en/api)',
    },
  })
  if (upstream.ok) ctx.waitUntil(cache.put(cacheKey, res.clone()))
  return res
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

  // A dedicated RPC (secret) first; public endpoints as fallbacks (some block datacenter IPs).
  let mints
  let lastErr
  for (const endpoint of mainnetRpcChain(env)) {
    try {
      const tokens = await getSeekerGenesisTokens(createSolanaRpc(endpoint), toAddress(address), {
        abortSignal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      })
      mints = tokens.map((t) => String(t.mint))
      break
    } catch (e) {
      lastErr = e
    }
  }
  // An RPC outage must not read as "you do not own a Seeker"
  if (!mints) return json({ verified: true, error: 'rpc_unavailable', message: String(lastErr?.message ?? lastErr) }, 503)
  return json({ verified: true, address, isSeekerOwner: mints.length > 0, sgtMints: mints })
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
