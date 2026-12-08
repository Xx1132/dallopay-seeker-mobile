/**
 * Rug-Pull Circuit Breaker — "Pay-With-Anything" guard.
 *
 * Before the app lets a customer pay with a long-tail SPL token (memecoin / altcoin), the Worker
 * pulls CoinGecko onchain data in parallel (token, info, pools, top holders), scores it 0-100 and
 * returns ALLOW (score >= 60) or BLOCK. It is FAIL-CLOSED: missing data, an upstream error or a
 * honeypot flag is a BLOCK, never a silent ALLOW. A BLOCK always carries a one-tap safe route
 * (USDC) the app offers instead.
 *
 * `assessToken` is a pure function (no I/O) so every rule is unit-tested with fixed inputs
 * (proxy/test/guard.test.mjs). The request/response shape mirrors dallopay-coingecko-agent's
 * /api/risk + /api/guard so either service can answer for the other.
 */

export const GUARD_POLICY = Object.freeze({
  minScore: 60, // below this the payment is refused
  failClosed: true,
  hardLiquidityFloorUsd: 10_000, // total pool liquidity under this: refuse whatever the score
  maxPriceImpact: 0.05, // this payment would move the deepest pool more than 5%: refuse
  crash24hPct: -40, // the deepest pool fell more than 40% in 24 h: refuse
  safeRoute: { asset: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', devnetMint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' },
})

/** Issuer-controlled stablecoins: an active mint/freeze authority is expected, a depeg is not. */
const STABLES = new Map([
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'USDC'],
  ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USDT'],
  ['2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFsgHg5h', 'PYUSD'],
])

const num = (v) => {
  const n = Number(v)
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n
}

function authority(v) {
  if (v === null || v === undefined || v === '' || v === 'unknown') return 'unknown'
  if (v === false || v === 'no' || v === 'none' || v === 'revoked') return 'revoked'
  return 'active'
}

export function priceImpact(tradeUsd, reserveUsd) {
  if (!reserveUsd || reserveUsd <= 0) return 1
  return tradeUsd / (reserveUsd / 2 + tradeUsd) // constant-product pool, payment meets one side
}

/** Normalise the raw CoinGecko onchain JSON into what the scorer needs. */
export function snapshotFrom({ mint, market, info, pools, holders }) {
  const m = market?.data?.attributes ?? null
  const i = info?.data?.attributes ?? null
  const ps = (pools?.data ?? []).map((p) => {
    const a = p.attributes ?? {}
    return {
      name: a.name,
      reserveUsd: num(a.reserve_in_usd) ?? 0,
      volume24hUsd: num(a.volume_usd?.h24) ?? 0,
      change: { m5: num(a.price_change_percentage?.m5), h1: num(a.price_change_percentage?.h1), h24: num(a.price_change_percentage?.h24) },
      tx1h: a.transactions?.h1 ?? null,
      tx24h: a.transactions?.h24 ?? null,
      createdAt: a.pool_created_at ?? null,
    }
  })
  const hl = holders?.data?.attributes?.holders
  return {
    mint,
    symbol: m?.symbol ?? i?.symbol ?? null,
    name: m?.name ?? i?.name ?? null,
    decimals: num(m?.decimals ?? i?.decimals),
    priceUsd: num(m?.price_usd),
    info: i,
    pools: ps,
    top10Pct: Array.isArray(hl) && hl.length ? hl.slice(0, 10).reduce((s, h) => s + (num(h.percentage) ?? 0), 0) : num(i?.holders?.distribution_percentage?.top_10),
  }
}

/**
 * Score a token for a payment of `amountUsd`. Returns the decision the app (and agents) act on.
 */
export function assessToken(snap, amountUsd, policy = GUARD_POLICY) {
  const reasons = [] // why points were taken off (shown in the block modal)
  const blocks = [] // hard stops: BLOCK regardless of the score
  const factors = []
  let score = 100
  const take = (pts, code, detail, level = 'bad') => {
    score -= pts
    reasons.push({ code, level, points: -pts, detail })
  }
  const good = (code, detail) => factors.push({ code, level: 'good', detail })

  if (!snap || snap.priceUsd === null || snap.priceUsd === undefined || !snap.pools?.length) {
    blocks.push({ code: 'DATA_UNAVAILABLE', detail: 'CoinGecko returned no price or pool for this token. Fail-closed: no data, no payment.' })
    return finish(0, snap, amountUsd, reasons, blocks, factors, {}, policy)
  }

  const stable = STABLES.get(snap.mint)
  const pools = snap.pools
  const deepest = pools.reduce((a, p) => (p.reserveUsd > (a?.reserveUsd ?? -1) ? p : a), null)
  const liquidityUsd = pools.reduce((s, p) => s + p.reserveUsd, 0)
  const impact = priceImpact(amountUsd, deepest?.reserveUsd ?? 0)
  const ch = deepest?.change ?? {}

  // 1. Liquidity
  if (liquidityUsd < policy.hardLiquidityFloorUsd) {
    take(35, 'LOW_LIQUIDITY', `Only $${compact(liquidityUsd)} of liquidity across ${pools.length} pools.`)
    blocks.push({ code: 'LOW_LIQUIDITY', detail: `Pool liquidity $${compact(liquidityUsd)} is under the $${compact(policy.hardLiquidityFloorUsd)} floor.` })
  } else if (liquidityUsd < 100_000) take(15, 'THIN_LIQUIDITY', `Thin liquidity: $${compact(liquidityUsd)}.`, 'warn')
  else if (liquidityUsd < 250_000) take(5, 'MODEST_LIQUIDITY', `Modest liquidity: $${compact(liquidityUsd)}.`, 'warn')
  else good('LIQUIDITY', `$${compact(liquidityUsd)} liquidity across ${pools.length} pools.`)

  // 2. Price impact of THIS payment
  if (impact > policy.maxPriceImpact) {
    take(25, 'PRICE_IMPACT', `A $${amountUsd} payment would move the deepest pool ~${pct(impact)}.`)
    blocks.push({ code: 'PRICE_IMPACT', detail: `Estimated slippage ${pct(impact)} exceeds ${pct(policy.maxPriceImpact)}.` })
  } else if (impact > 0.02) take(12, 'PRICE_IMPACT', `Payment slippage ~${pct(impact)}.`, 'warn')
  else if (impact > 0.005) take(4, 'PRICE_IMPACT', `Payment slippage ~${pct(impact)}.`, 'warn')
  else good('PRICE_IMPACT', `Payment slippage ~${pct(impact)}.`)

  // 3. Volatility (24 h and 1 h moves of the deepest pool) / stablecoin peg
  if (stable) {
    const depeg = Math.abs(snap.priceUsd - 1)
    if (depeg > 0.02) {
      take(45, 'DEPEG', `${stable} trades at $${snap.priceUsd.toFixed(4)} (${pct(depeg)} off peg).`)
      blocks.push({ code: 'DEPEG', detail: `${stable} is ${pct(depeg)} away from $1.` })
    } else good('PEG', `${stable} at $${snap.priceUsd.toFixed(4)}.`)
  } else {
    const d24 = ch.h24 ?? 0
    const d1 = ch.h1 ?? 0
    if (d24 <= policy.crash24hPct) {
      take(35, 'CRASH_24H', `Crashed ${d24.toFixed(1)}% in 24 h.`)
      blocks.push({ code: 'CRASH_24H', detail: `Price fell ${d24.toFixed(1)}% in 24 h (limit ${policy.crash24hPct}%).` })
    } else if (Math.abs(d24) > 100) take(35, 'EXTREME_VOLATILITY', `Moved ${d24 > 0 ? '+' : ''}${d24.toFixed(0)}% in 24 h: pump-and-dump pattern.`)
    else if (Math.abs(d24) > 50) take(25, 'VOLATILE_24H', `Moved ${d24.toFixed(1)}% in 24 h.`)
    else if (d24 < -25) take(20, 'DUMP_24H', `Dropped ${d24.toFixed(1)}% in 24 h.`)
    else if (Math.abs(d24) > 20) take(10, 'VOLATILE_24H', `Moved ${d24.toFixed(1)}% in 24 h.`, 'warn')
    else good('VOLATILITY', `24 h move ${d24.toFixed(1)}%.`)
    if (Math.abs(d1) > 15) take(15, 'VOLATILE_1H', `Moved ${d1.toFixed(1)}% in the last hour.`)
  }

  // Pool age: rugs happen in a pool's first days
  const ageH = deepest?.createdAt ? (Date.now() - Date.parse(deepest.createdAt)) / 3.6e6 : null
  if (ageH !== null && Number.isFinite(ageH) && ageH < 72 && !stable) take(15, 'NEW_POOL', `Deepest pool is only ${ageH < 1 ? '<1' : Math.round(ageH)} h old.`, 'warn')

  // 4. Token safety (CoinGecko /info)
  const i = snap.info ?? {}
  if (!stable) {
    if (authority(i.mint_authority) === 'active') take(25, 'MINT_AUTHORITY', 'Mint authority is active: supply can be inflated.')
    if (authority(i.freeze_authority) === 'active') take(20, 'FREEZE_AUTHORITY', 'Freeze authority is active: balances can be frozen.')
  }
  if (i.is_honeypot === 'yes' || i.is_honeypot === true) {
    take(60, 'HONEYPOT', 'CoinGecko flags this token as a honeypot.')
    blocks.push({ code: 'HONEYPOT', detail: 'Honeypot flag: buys may succeed while sells fail.' })
  }
  if (snap.top10Pct !== null && snap.top10Pct !== undefined && !stable) {
    if (snap.top10Pct > 60) take(15, 'CONCENTRATED', `Top 10 wallets hold ${snap.top10Pct.toFixed(1)}%.`)
    else if (snap.top10Pct > 35) take(5, 'CONCENTRATED', `Top 10 wallets hold ${snap.top10Pct.toFixed(1)}%.`, 'warn')
  }
  const holders = num(i.holders?.count)
  if (holders !== null && holders < 500) take(10, 'FEW_HOLDERS', `Only ${holders} holders.`, 'warn')
  if (i.coingecko_coin_id && !stable) {
    score = Math.min(100, score + 10)
    factors.push({ code: 'COINGECKO_LISTED', level: 'good', points: 10, detail: `Listed on CoinGecko as "${i.coingecko_coin_id}".` })
  }
  const gt = num(i.gt_score)
  if (gt !== null && gt < 30) take(10, 'LOW_GT_SCORE', `GeckoTerminal score ${gt.toFixed(0)}/100.`, 'warn')

  // 5. One-way flow (sell pressure in the last hour, top 5 pools)
  let buys = 0
  let sells = 0
  for (const p of pools.slice(0, 5)) {
    buys += p.tx1h?.buys ?? 0
    sells += p.tx1h?.sells ?? 0
  }
  const sellRatio = buys + sells >= 10 ? sells / (buys + sells) : null
  if (sellRatio !== null && sellRatio > 0.7) take(10, 'SELL_PRESSURE', `${Math.round(sellRatio * 100)}% of last-hour trades are sells.`)

  return finish(score, snap, amountUsd, reasons, blocks, factors, { liquidityUsd, deepestPoolUsd: deepest?.reserveUsd ?? 0, priceImpact: impact, change1h: ch.h1, change24h: ch.h24, poolAgeHours: ageH, top10Pct: snap.top10Pct ?? null, holders, gtScore: gt, sellRatio1h: sellRatio }, policy)
}

function finish(rawScore, snap, amountUsd, reasons, blocks, factors, metrics, policy) {
  const score = Math.max(0, Math.min(100, Math.round(rawScore)))
  const verdict = blocks.length === 0 && score >= policy.minScore ? 'ALLOW' : 'BLOCK'
  if (score < policy.minScore && !blocks.some((b) => b.code === 'SCORE_BELOW_THRESHOLD')) {
    blocks.unshift({ code: 'SCORE_BELOW_THRESHOLD', detail: `Safety score ${score} is under ${policy.minScore}.` })
  }
  const tokenAmount = verdict === 'ALLOW' && snap?.priceUsd ? amountUsd / snap.priceUsd : null
  return {
    verdict,
    score,
    safety_score: score, // agent-compatible alias
    threshold: policy.minScore,
    failClosed: policy.failClosed,
    token: snap ? { mint: snap.mint, symbol: snap.symbol, name: snap.name, decimals: snap.decimals, priceUsd: snap.priceUsd } : null,
    amountUsd,
    tokenAmount,
    blocks: verdict === 'BLOCK' ? blocks : [],
    reasons,
    factors,
    metrics,
    safeRoute:
      verdict === 'BLOCK'
        ? { asset: policy.safeRoute.asset, mint: policy.safeRoute.mint, devnetMint: policy.safeRoute.devnetMint, amount: amountUsd, message: `Pay $${amountUsd} in USDC instead: no slippage, no rug risk.` }
        : null,
  }
}

const compact = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(0))
const pct = (x) => `${(x * 100).toFixed(x < 0.01 ? 3 : 2)}%`
