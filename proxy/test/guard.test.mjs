// Unit tests for the Rug-Pull Circuit Breaker scorer (pure, no network).  Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { GUARD_POLICY, assessToken, priceImpact, snapshotFrom } from '../src/guard.js'

const BONKISH = {
  mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  symbol: 'BONK',
  name: 'Bonk',
  decimals: 5,
  priceUsd: 0.000021,
  info: { mint_authority: 'no', freeze_authority: 'no', is_honeypot: 'no', holders: { count: 950000 }, gt_score: 92 },
  pools: [
    { reserveUsd: 9_800_000, change: { h1: 0.4, h24: -3.2 }, tx1h: { buys: 420, sells: 380 } },
    { reserveUsd: 2_100_000, change: { h1: 0.3, h24: -3.0 }, tx1h: { buys: 90, sells: 70 } },
  ],
  top10Pct: 31,
}

const RUG = {
  mint: 'RuGXpattern1111111111111111111111111111111',
  symbol: 'RUGX',
  name: 'Fresh launch',
  decimals: 6,
  priceUsd: 0.0004,
  info: { mint_authority: 'yes', freeze_authority: 'no', is_honeypot: 'unknown', holders: { count: 140 }, gt_score: 12 },
  pools: [{ reserveUsd: 6_200, change: { h1: -22, h24: -61 }, tx1h: { buys: 12, sells: 58 } }],
  top10Pct: 88,
}

test('a deep, calm, distributed token is ALLOWED with a token amount', () => {
  const d = assessToken(BONKISH, 8.5)
  assert.equal(d.verdict, 'ALLOW')
  assert.ok(d.score >= GUARD_POLICY.minScore, `score ${d.score}`)
  assert.equal(d.safeRoute, null)
  assert.ok(Math.abs(d.tokenAmount - 8.5 / 0.000021) < 1e-6)
})

test('a thin, crashing, concentrated token is BLOCKED with a USDC safe route', () => {
  const d = assessToken(RUG, 8.5)
  assert.equal(d.verdict, 'BLOCK')
  assert.ok(d.score < GUARD_POLICY.minScore)
  const codes = d.blocks.map((b) => b.code)
  for (const c of ['SCORE_BELOW_THRESHOLD', 'LOW_LIQUIDITY', 'CRASH_24H']) assert.ok(codes.includes(c), `missing ${c} in ${codes}`)
  assert.equal(d.safeRoute.asset, 'USDC')
  assert.equal(d.tokenAmount, null)
})

test('fail-closed: no data is a BLOCK, never an ALLOW', () => {
  for (const snap of [null, { ...BONKISH, priceUsd: null }, { ...BONKISH, pools: [] }]) {
    const d = assessToken(snap, 10)
    assert.equal(d.verdict, 'BLOCK')
    assert.equal(d.score, 0)
    assert.ok(d.blocks.some((b) => b.code === 'DATA_UNAVAILABLE'))
  }
})

test('a honeypot is blocked even when everything else looks fine', () => {
  const d = assessToken({ ...BONKISH, info: { ...BONKISH.info, is_honeypot: 'yes' } }, 8.5)
  assert.equal(d.verdict, 'BLOCK')
  assert.ok(d.blocks.some((b) => b.code === 'HONEYPOT'))
})

test('a big payment into a small pool trips the price-impact breaker', () => {
  const snap = { ...BONKISH, pools: [{ reserveUsd: 60_000, change: { h1: 0, h24: 1 }, tx1h: { buys: 5, sells: 5 } }] }
  const d = assessToken(snap, 5_000)
  assert.ok(priceImpact(5_000, 60_000) > GUARD_POLICY.maxPriceImpact)
  assert.equal(d.verdict, 'BLOCK')
  assert.ok(d.blocks.some((b) => b.code === 'PRICE_IMPACT'))
})

test('USDC: issuer authority is expected, a depeg is not', () => {
  const usdc = { ...BONKISH, mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', priceUsd: 1.0001, info: { mint_authority: 'yes', freeze_authority: 'yes' } }
  assert.equal(assessToken(usdc, 50).verdict, 'ALLOW')
  assert.equal(assessToken({ ...usdc, priceUsd: 0.93 }, 50).verdict, 'BLOCK')
})

test('snapshotFrom reads CoinGecko onchain JSON', () => {
  const snap = snapshotFrom({
    mint: 'M',
    market: { data: { attributes: { symbol: 'X', name: 'X', decimals: 6, price_usd: '0.5' } } },
    info: { data: { attributes: { mint_authority: 'no', holders: { count: 10, distribution_percentage: { top_10: '42.5' } } } } },
    pools: { data: [{ attributes: { reserve_in_usd: '123456.7', price_change_percentage: { h1: '1.5', h24: '-4' }, transactions: { h1: { buys: 3, sells: 1 } } } }] },
    holders: null,
  })
  assert.equal(snap.priceUsd, 0.5)
  assert.equal(snap.pools[0].reserveUsd, 123456.7)
  assert.equal(snap.pools[0].change.h24, -4)
  assert.equal(snap.top10Pct, 42.5)
})
