// Pay-With-Anything ranking (v1.4): grade, order, recommendation, NFT filter, merge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gradeOf, isFungible, mergeHoldings, rankTokens, type Holding } from '../lib/token-ranking.ts'
import type { GuardDecision } from '../lib/guard.ts'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const DEVNET_USDC = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
const WSOL = 'So11111111111111111111111111111111111111112'

function decision(
  mint: string,
  verdict: 'ALLOW' | 'BLOCK',
  score: number,
  priceUsd: number | null,
  opts: { impact?: number; red?: boolean } = {},
): GuardDecision {
  return {
    verdict,
    score,
    threshold: 60,
    failClosed: true,
    token: { mint, symbol: null, name: null, decimals: 6, priceUsd },
    amountUsd: 10,
    tokenAmount: verdict === 'ALLOW' && priceUsd ? 10 / priceUsd : null,
    blocks: verdict === 'BLOCK' ? [{ code: 'SCORE_BELOW_THRESHOLD', detail: 'low' }] : [],
    reasons: opts.red ? [{ code: 'MINT_AUTHORITY', level: 'bad', points: -25, detail: 'mint authority' }] : [],
    metrics: { priceImpact: opts.impact ?? 0.001 },
    safeRoute:
      verdict === 'BLOCK' ? { asset: 'USDC', mint: USDC, devnetMint: DEVNET_USDC, amount: 10, message: '' } : null,
    latencyMs: 1,
  }
}

const guardMint = (h: Holding) => (h.settle === 'SOL' ? WSOL : h.settle === 'USDC' ? USDC : h.mint)

test('grades: SAFE needs ALLOW, score >= 80 and no red reason; anything else ALLOW is CAUTION; no answer is BLOCK', () => {
  assert.equal(gradeOf(decision('a', 'ALLOW', 95, 1)), 'SAFE')
  assert.equal(gradeOf(decision('a', 'ALLOW', 79, 1)), 'CAUTION')
  assert.equal(gradeOf(decision('a', 'ALLOW', 90, 1, { red: true })), 'CAUTION')
  assert.equal(gradeOf(decision('a', 'BLOCK', 90, 1)), 'BLOCK')
  assert.equal(gradeOf(undefined), 'BLOCK')
})

test('USDC that covers the bill is recommended over a SAFE swap token and over SOL', () => {
  const holdings: Holding[] = [
    { mint: 'BONK', symbol: 'BONK', amount: 1e7, decimals: 5, source: 'mainnet' },
    { mint: WSOL, symbol: 'SOL', amount: 2, decimals: 9, source: 'cluster', settle: 'SOL' },
    { mint: DEVNET_USDC, symbol: 'USDC', amount: 50, decimals: 6, source: 'cluster', settle: 'USDC' },
  ]
  const ranked = rankTokens(
    holdings,
    {
      BONK: decision('BONK', 'ALLOW', 100, 0.00002),
      [WSOL]: decision(WSOL, 'ALLOW', 100, 150),
      [USDC]: decision(USDC, 'ALLOW', 100, 1),
    },
    10,
    guardMint,
  )
  assert.deepEqual(
    ranked.map((r) => r.symbol),
    ['USDC', 'SOL', 'BONK'],
  )
  assert.equal(ranked[0].recommended, true)
  assert.equal(ranked.filter((r) => r.recommended).length, 1)
  assert.equal(ranked[0].costPct, 0)
  assert.equal(ranked[2].costPct, 0.001)
})

test('a token the wallet cannot cover is never recommended; the next one that can is', () => {
  const holdings: Holding[] = [
    { mint: DEVNET_USDC, symbol: 'USDC', amount: 1, decimals: 6, source: 'cluster', settle: 'USDC' },
    { mint: WSOL, symbol: 'SOL', amount: 1, decimals: 9, source: 'cluster', settle: 'SOL' },
  ]
  const ranked = rankTokens(
    holdings,
    { [WSOL]: decision(WSOL, 'ALLOW', 100, 150), [USDC]: decision(USDC, 'ALLOW', 100, 1) },
    10,
    guardMint,
  )
  assert.deepEqual(
    ranked.map((r) => [r.symbol, r.covers, r.recommended]),
    [
      ['SOL', true, true],
      ['USDC', false, false],
    ],
  )
})

test('BLOCK sorts last, gets no amount and is never recommended, even when it is the only thing held', () => {
  const holdings: Holding[] = [{ mint: 'RUG', symbol: 'RUG', amount: 1e9, decimals: 6, source: 'mainnet' }]
  const ranked = rankTokens(holdings, { RUG: decision('RUG', 'BLOCK', 20, 0.01) }, 10)
  assert.equal(ranked[0].grade, 'BLOCK')
  assert.equal(ranked[0].needed, null)
  assert.equal(ranked[0].recommended, false)
})

test('within a grade, the cheaper swap ranks first; a quick pick the wallet does not hold never covers', () => {
  const holdings: Holding[] = [
    { mint: 'WIF', symbol: 'WIF', amount: 100, decimals: 6, source: 'mainnet' },
    { mint: 'JUP', symbol: 'JUP', amount: 100, decimals: 6, source: 'mainnet' },
    { mint: 'SKR', symbol: 'SKR', amount: 0, decimals: 0, source: 'none' },
  ]
  const d = {
    WIF: decision('WIF', 'ALLOW', 90, 1, { impact: 0.004 }),
    JUP: decision('JUP', 'ALLOW', 90, 1, { impact: 0.0005 }),
    SKR: decision('SKR', 'ALLOW', 90, 1, { impact: 0.0001 }),
  }
  const ranked = rankTokens(holdings, d, 10)
  assert.deepEqual(
    ranked.map((r) => r.symbol),
    ['JUP', 'WIF', 'SKR'],
  )
  assert.equal(ranked[2].covers, false)
  assert.equal(ranked[0].recommended, true)
})

test('a mint read without a name takes the symbol CoinGecko gave the guard', () => {
  const d = decision('Mint1111', 'ALLOW', 90, 2)
  d.token!.symbol = 'mew'
  const [r] = rankTokens(
    [{ mint: 'Mint1111', symbol: 'Mint…', amount: 10, decimals: 6, source: 'mainnet' }],
    { Mint1111: d },
    10,
  )
  assert.equal(r.symbol, 'MEW')
})

test('NFTs such as the Seeker Genesis Token are not payment options', () => {
  assert.equal(isFungible('1', 0), false)
  assert.equal(isFungible('0', 6), false)
  assert.equal(isFungible('1', 6), true)
  assert.equal(isFungible('25', 0), true)
})

test('merge keeps the spendable cluster balance, drops a quick pick already held, and caps the list', () => {
  const merged = mergeHoldings(
    [
      [{ mint: 'BONK', symbol: 'BONK', amount: 0, decimals: 0, source: 'none' }],
      [{ mint: 'BONK', symbol: 'BONK', amount: 5, decimals: 5, source: 'mainnet' }],
      [{ mint: DEVNET_USDC, symbol: 'USDC', amount: 3, decimals: 6, source: 'cluster', settle: 'USDC' }],
    ],
    12,
    guardMint,
  )
  assert.deepEqual(
    merged.map((h) => `${h.symbol}:${h.source}`),
    ['USDC:cluster', 'BONK:mainnet'],
  )
  const many = Array.from({ length: 20 }, (_, i): Holding => ({
    mint: `M${i}`,
    symbol: `M${i}`,
    amount: 1,
    decimals: 6,
    source: 'mainnet',
  }))
  assert.equal(mergeHoldings([many], 12).length, 12)
})
