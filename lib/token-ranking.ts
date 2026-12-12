/**
 * Pay-With-Anything ranking (v1.4). Pure functions only: no React Native, no network, so every rule is
 * unit-tested with fixed inputs (tests/token-ranking.test.mts).
 *
 * Input: the tokens the connected wallet holds (and, below them, the quick picks it does not hold), each
 * with the Rug-Pull Circuit Breaker's decision for THIS bill. Output: one list, sorted safest and cheapest
 * first, plus the one token we recommend.
 *
 * Grades (shown as chips, never by colour alone):
 *   SAFE     ALLOW, score >= 80 and no red ("bad") reason
 *   CAUTION  ALLOW, but score 60-79 or a red reason (e.g. active mint authority) the score absorbed
 *   BLOCK    the guard said BLOCK, or there is no decision yet: fail-closed, exactly like the guard
 *
 * Order: grade → can this wallet cover the bill → settles without a swap (USDC, then SOL) → estimated
 * swap cost (the guard's price impact for this bill) → score.
 * Recommended: the first token that is not BLOCK and that the wallet can cover. None → no recommendation.
 */
import type { GuardDecision } from './guard'

export type Grade = 'SAFE' | 'CAUTION' | 'BLOCK'
/** where the balance was read: the selected cluster (spendable now), the same address on mainnet, or not held */
export type HoldingSource = 'cluster' | 'mainnet' | 'none'

export type Holding = {
  mint: string
  symbol: string
  /** UI amount (decimals applied); 0 for a quick pick the wallet does not hold */
  amount: number
  decimals: number
  source: HoldingSource
  /** SOL and USDC settle straight to the merchant on the payment network; others go through a swap */
  settle?: 'SOL' | 'USDC'
}

export type RankedToken = Holding & {
  grade: Grade
  score: number | null
  decision?: GuardDecision
  /** tokens of this mint needed for the bill (guard ALLOW only) */
  needed: number | null
  /** USD value of what the wallet holds, from the guard's CoinGecko price */
  heldUsd: number | null
  covers: boolean
  /** estimated cost of paying with it: 0 for a direct USDC/SOL transfer, else the swap's price impact */
  costPct: number | null
  recommended: boolean
}

export const SAFE_MIN_SCORE = 80
const GRADE_ORDER: Record<Grade, number> = { SAFE: 0, CAUTION: 1, BLOCK: 2 }

export function gradeOf(decision: GuardDecision | undefined | null): Grade {
  if (!decision || decision.verdict !== 'ALLOW') return 'BLOCK'
  const red = decision.reasons?.some((r) => r.level === 'bad') ?? false
  return decision.score >= SAFE_MIN_SCORE && !red ? 'SAFE' : 'CAUTION'
}

/**
 * Rank the wallet's tokens for a bill of `billUsd`. `decisions` is keyed by the mint the guard was asked
 * about (`guardMint(h)`: a devnet USDC holding is checked as mainnet USDC, the asset it stands for).
 */
export function rankTokens(
  holdings: Holding[],
  decisions: Record<string, GuardDecision | undefined>,
  billUsd: number,
  guardMint: (h: Holding) => string = (h) => h.mint,
): RankedToken[] {
  const rows: RankedToken[] = holdings.map((h) => {
    const decision = decisions[guardMint(h)]
    const grade = gradeOf(decision)
    const price = decision?.token?.priceUsd ?? null
    const heldUsd = price !== null && Number.isFinite(price) ? h.amount * price : null
    const needed = grade !== 'BLOCK' ? (decision?.tokenAmount ?? (price ? billUsd / price : null)) : null
    // a direct SOL transfer also pays the network fee from the same balance: keep a small margin
    const margin = h.settle === 'SOL' ? 0.00001 : 0
    const covers = h.source !== 'none' && needed !== null && h.amount >= needed + margin
    const costPct = h.settle ? 0 : grade === 'BLOCK' ? null : (decision?.metrics?.priceImpact ?? null)
    // a mint the wallet read could not name (shown as 'AbCd…') takes CoinGecko's symbol when the guard has it
    const symbol = h.symbol.endsWith('…') && decision?.token?.symbol ? decision.token.symbol.toUpperCase() : h.symbol
    return {
      ...h,
      symbol,
      grade,
      score: decision ? decision.score : null,
      decision,
      needed,
      heldUsd,
      covers,
      costPct,
      recommended: false,
    }
  })
  rows.sort(compareRanked)
  const best = rows.find((r) => r.grade !== 'BLOCK' && r.covers)
  if (best) best.recommended = true
  return rows
}

export function compareRanked(a: RankedToken, b: RankedToken): number {
  return (
    GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] ||
    Number(b.covers) - Number(a.covers) ||
    settleOrder(a) - settleOrder(b) ||
    (a.costPct ?? 1) - (b.costPct ?? 1) ||
    (b.score ?? -1) - (a.score ?? -1) ||
    a.symbol.localeCompare(b.symbol)
  )
}

const settleOrder = (r: Holding) => (r.settle === 'USDC' ? 0 : r.settle === 'SOL' ? 1 : 2)

/** Fungible SPL balances only: NFTs (amount 1, decimals 0) such as the Seeker Genesis Token are not payment options. */
export function isFungible(amountRaw: string, decimals: number): boolean {
  return !(decimals === 0 && amountRaw === '1') && amountRaw !== '0'
}

/** One entry per guard mint, at most `max`, cluster balances first (they are spendable now). */
export function mergeHoldings(
  lists: Holding[][],
  max = 12,
  guardMint: (h: Holding) => string = (h) => h.mint,
): Holding[] {
  const out: Holding[] = []
  const seen = new Set<string>()
  const rank = (s: HoldingSource) => (s === 'cluster' ? 0 : s === 'mainnet' ? 1 : 2)
  for (const h of lists.flat().sort((a, b) => rank(a.source) - rank(b.source))) {
    const k = `${guardMint(h)}:${h.source === 'none' ? 'none' : 'held'}`
    if (seen.has(k) || (h.source === 'none' && seen.has(`${guardMint(h)}:held`))) continue
    seen.add(k)
    out.push(h)
    if (out.length >= max) break
  }
  return out
}
