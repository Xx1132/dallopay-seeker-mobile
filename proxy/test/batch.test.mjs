// POST /guard/batch (v1.4 wallet ranking): request checks, one result per distinct mint, fail-closed.
// Runs the Worker's own fetch handler with a mocked CoinGecko (globalThis.fetch + a memory Cache API).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const RUG = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin'
const ctx = { waitUntil() {} }
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } }

const post = (body, env = {}) =>
  worker.fetch(
    new Request('https://proxy.test/guard/batch', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
    env,
    ctx,
  )

test('rejects a body without a mints array, too many mints, bad addresses and bad amounts', async () => {
  assert.equal((await post('nope')).status, 400)
  assert.equal((await post({ amount_usd: 5 })).status, 400)
  assert.equal((await post({ mints: [], amount_usd: 5 })).status, 400)
  const many = Array.from({ length: 13 }, (_, i) => `${'1'.repeat(31)}${'ABCDEFGHJKLMN'[i]}`)
  const r = await post({ mints: many, amount_usd: 5 })
  assert.equal(r.status, 400)
  assert.equal((await r.json()).error, 'too_many_mints')
  assert.equal((await (await post({ mints: ['0xabc'], amount_usd: 5 })).json()).error, 'invalid_token_address')
  assert.equal((await (await post({ mints: [BONK], amount_usd: -1 })).json()).error, 'invalid_amount')
  assert.equal((await post({ mints: [BONK], amount_usd: 5, network: 'ethereum' })).status, 400)
})

test('without a CoinGecko key every mint is a fail-closed BLOCK, one result per distinct mint', async () => {
  const r = await post({ mints: [BONK, USDC, BONK], amount_usd: 5 })
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('access-control-allow-origin'), '*')
  const body = await r.json()
  assert.equal(body.count, 2)
  assert.deepEqual(
    body.results.map((d) => d.mint),
    [BONK, USDC],
  )
  for (const d of body.results) {
    assert.equal(d.verdict, 'BLOCK')
    assert.equal(d.tokenAmount, null)
    assert.equal(d.safeRoute.asset, 'USDC')
  }
  assert.match(body.data.attribution, /CoinGecko/)
})

test('scores each mint with the single-mint scorer: a deep pool passes, a thin new pool is blocked', async () => {
  const deep = {
    market: { data: { attributes: { symbol: 'BONK', name: 'Bonk', decimals: 5, price_usd: '0.00002' } } },
    pools: {
      data: [
        {
          attributes: {
            reserve_in_usd: '25000000',
            price_change_percentage: { h1: '0.4', h24: '-2' },
            pool_created_at: '2023-01-01T00:00:00Z',
          },
        },
      ],
    },
    info: { data: { attributes: { mint_authority: 'no', freeze_authority: 'no', coingecko_coin_id: 'bonk' } } },
  }
  const thin = {
    market: { data: { attributes: { symbol: 'RUG', name: 'Rug', decimals: 6, price_usd: '0.001' } } },
    pools: {
      data: [
        {
          attributes: {
            reserve_in_usd: '3000',
            price_change_percentage: { h1: '30', h24: '400' },
            pool_created_at: new Date().toISOString(),
          },
        },
      ],
    },
    info: { data: { attributes: { mint_authority: 'yes', freeze_authority: 'yes' } } },
  }
  const real = globalThis.fetch
  const asked = []
  globalThis.fetch = async (url) => {
    const u = String(url)
    asked.push(u)
    const data = u.includes(BONK) ? deep : thin
    const key = u.endsWith('/pools') ? 'pools' : u.endsWith('/info') ? 'info' : 'market'
    return new Response(JSON.stringify(data[key]), { status: 200 })
  }
  try {
    const body = await (
      await post({ mints: [BONK, RUG], amount_usd: 5 }, { COINGECKO_API_KEY: 'test-key', COINGECKO_PLAN: 'demo' })
    ).json()
    const by = Object.fromEntries(body.results.map((d) => [d.mint, d]))
    assert.equal(by[BONK].verdict, 'ALLOW')
    assert.equal(by[BONK].tokenAmount, 5 / 0.00002)
    assert.equal(by[RUG].verdict, 'BLOCK')
    assert.ok(by[RUG].blocks.some((b) => b.code === 'LOW_LIQUIDITY'))
    // 3 CoinGecko calls per mint on the Demo plan (no top_holders), fired in parallel
    assert.equal(asked.length, 6)
  } finally {
    globalThis.fetch = real
  }
})
