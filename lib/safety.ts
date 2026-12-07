/**
 * "Scan before you buy" — turns CoinGecko onchain data into plain-language safety badges.
 * Pure functions (no I/O) so they are unit-testable.
 */
import type { Holder, Pool, TokenInfo } from './coingecko'

export type Level = 'good' | 'warn' | 'bad' | 'info'
export type Badge = { key: string; level: Level; title: string; detail: string }
export type Grade = 'SAFE' | 'CAUTION' | 'HIGH RISK'
export type SafetyReport = {
  score: number
  grade: Grade
  badges: Badge[]
  liquidityUsd: number
  top10Pct: number | null
  sellRatio24h: number | null
  sellRatio1h: number | null
}

/** Regulated, issuer-controlled stablecoins: active mint/freeze authority is expected. */
const ISSUER_CONTROLLED = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFsgHg5h', // PYUSD
])

function authorityState(v: TokenInfo['mint_authority']): 'revoked' | 'active' | 'unknown' {
  if (v === null || v === undefined || v === 'unknown' || v === '') return 'unknown'
  if (v === false || v === 'no' || v === 'none' || v === 'revoked') return 'revoked'
  return 'active'
}

export function sumWindow(pools: Pool[], key: 'tx1h' | 'tx24h') {
  let buys = 0
  let sells = 0
  for (const p of pools.slice(0, 5)) {
    buys += p[key]?.buys ?? 0
    sells += p[key]?.sells ?? 0
  }
  return buys + sells > 0 ? sells / (buys + sells) : null
}

/** Constant-product price impact for a trade of `tradeUsd` against a pool holding `reserveUsd` (both sides). */
export function priceImpact(tradeUsd: number, reserveUsd: number): number {
  if (reserveUsd <= 0) return 1
  const side = reserveUsd / 2
  return tradeUsd / (side + tradeUsd)
}

export function buildSafetyReport(info: TokenInfo, pools: Pool[], holders: Holder[] | null): SafetyReport {
  const badges: Badge[] = []
  let score = 100
  const issuer = ISSUER_CONTROLLED.has(info.address)

  const mint = authorityState(info.mint_authority)
  const freeze = authorityState(info.freeze_authority)
  if (issuer) {
    badges.push({
      key: 'issuer',
      level: 'info',
      title: 'Regulated stablecoin',
      detail: 'Mint & freeze are held by the issuer — expected for a fiat-backed stablecoin.',
    })
  } else {
    if (mint === 'active') {
      score -= 30
      badges.push({ key: 'mint', level: 'bad', title: 'Mint authority ACTIVE', detail: 'The creator can print unlimited new tokens and dilute you.' })
    } else if (mint === 'revoked') {
      badges.push({ key: 'mint', level: 'good', title: 'Mint authority revoked', detail: 'Supply is fixed — nobody can mint more.' })
    } else {
      score -= 5
      badges.push({ key: 'mint', level: 'warn', title: 'Mint authority unknown', detail: 'CoinGecko has no authority data for this token yet.' })
    }
    if (freeze === 'active') {
      score -= 25
      badges.push({ key: 'freeze', level: 'bad', title: 'Freeze authority ACTIVE', detail: 'Your tokens could be frozen so you cannot sell.' })
    } else if (freeze === 'revoked') {
      badges.push({ key: 'freeze', level: 'good', title: 'Freeze authority revoked', detail: 'Nobody can freeze your wallet balance.' })
    }
  }

  if (info.is_honeypot === 'yes' || info.is_honeypot === true) {
    score -= 50
    badges.push({ key: 'honeypot', level: 'bad', title: 'Honeypot flagged', detail: 'Buys may succeed while sells fail.' })
  }

  // Holder concentration — prefer top_holders, fall back to /info distribution
  let top10: number | null = null
  if (holders && holders.length) top10 = holders.slice(0, 10).reduce((s, h) => s + h.percentage, 0)
  else if (info.holders?.distribution_percentage?.top_10) top10 = Number(info.holders.distribution_percentage.top_10)
  if (top10 !== null && !issuer) {
    if (top10 > 60) {
      score -= 20
      badges.push({ key: 'holders', level: 'bad', title: `Top 10 hold ${top10.toFixed(1)}%`, detail: 'A few wallets can crash the price at any time.' })
    } else if (top10 > 35) {
      score -= 8
      badges.push({ key: 'holders', level: 'warn', title: `Top 10 hold ${top10.toFixed(1)}%`, detail: 'Moderately concentrated ownership.' })
    } else {
      badges.push({ key: 'holders', level: 'good', title: `Top 10 hold ${top10.toFixed(1)}%`, detail: 'Ownership is well distributed.' })
    }
  }
  if (info.holders?.count) {
    const c = info.holders.count
    if (c < 500) {
      score -= 10
      badges.push({ key: 'holdercount', level: 'warn', title: `${c.toLocaleString()} holders`, detail: 'Very young or thinly held token.' })
    }
  }

  // Liquidity
  const liquidityUsd = pools.reduce((s, p) => s + p.reserveUsd, 0)
  if (liquidityUsd < 10_000) {
    score -= 25
    badges.push({ key: 'liq', level: 'bad', title: `Liquidity $${fmtCompact(liquidityUsd)}`, detail: 'Even small trades will move the price a lot.' })
  } else if (liquidityUsd < 250_000) {
    score -= 10
    badges.push({ key: 'liq', level: 'warn', title: `Liquidity $${fmtCompact(liquidityUsd)}`, detail: 'Watch slippage on larger trades.' })
  } else {
    badges.push({ key: 'liq', level: 'good', title: `Liquidity $${fmtCompact(liquidityUsd)}`, detail: `Across ${pools.length} Solana pools.` })
  }

  // Sell pressure
  const sell24 = sumWindow(pools, 'tx24h')
  const sell1 = sumWindow(pools, 'tx1h')
  const ref = sell1 ?? sell24
  if (ref !== null) {
    if (ref > 0.65) {
      score -= 10
      badges.push({ key: 'sell', level: 'bad', title: `Heavy selling (${Math.round(ref * 100)}% sells)`, detail: 'Recent transactions are dominated by sellers.' })
    } else if (ref > 0.55) {
      score -= 4
      badges.push({ key: 'sell', level: 'warn', title: `Sell pressure ${Math.round(ref * 100)}%`, detail: 'Slightly more sellers than buyers recently.' })
    } else {
      badges.push({ key: 'sell', level: 'good', title: `Buy-side ${Math.round((1 - ref) * 100)}%`, detail: 'No unusual selling right now.' })
    }
  }

  const ch24 = pools[0]?.priceChange24h
  if (ch24 !== undefined && ch24 < -30) {
    score -= 10
    badges.push({ key: 'dump', level: 'bad', title: `${ch24.toFixed(1)}% in 24h`, detail: 'Sharp price drop in the top pool.' })
  }

  if (typeof info.gt_score === 'number') {
    const gt = info.gt_score
    if (gt < 30) score -= 10
    badges.push({
      key: 'gt',
      level: gt >= 60 ? 'good' : gt >= 30 ? 'warn' : 'bad',
      title: `GT Score ${gt.toFixed(0)}/100`,
      detail: 'GeckoTerminal trust score (pool, tx, holders, info).',
    })
  }

  score = Math.max(0, Math.min(100, Math.round(score)))
  const grade: Grade = score >= 80 ? 'SAFE' : score >= 55 ? 'CAUTION' : 'HIGH RISK'
  return { score, grade, badges, liquidityUsd, top10Pct: top10, sellRatio24h: sell24, sellRatio1h: sell1 }
}

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '-'
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return n.toFixed(2)
}
