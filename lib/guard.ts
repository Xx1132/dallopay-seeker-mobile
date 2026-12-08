/**
 * Rug-Pull Circuit Breaker client. The scoring runs in the Worker (proxy/src/guard.js) on CoinGecko
 * Analyst data; the app only asks "may I pay $X with this mint?" and obeys the answer.
 * Fail-closed on the client too: a network error or a non-200 is treated as BLOCK.
 */
import { AppConfig, MAINNET_USDC_MINT } from '@/constants/app-config'

export type GuardReason = { code: string; level?: 'bad' | 'warn' | 'good'; points?: number; detail: string }
export type GuardDecision = {
  verdict: 'ALLOW' | 'BLOCK'
  score: number
  threshold: number
  failClosed: boolean
  token: { mint: string; symbol: string | null; name: string | null; decimals: number | null; priceUsd: number | null } | null
  amountUsd: number
  tokenAmount: number | null
  blocks: GuardReason[]
  reasons: GuardReason[]
  metrics: {
    liquidityUsd?: number
    priceImpact?: number
    change1h?: number | null
    change24h?: number | null
    poolAgeHours?: number | null
    top10Pct?: number | null
  }
  safeRoute: { asset: 'USDC'; mint: string; devnetMint: string; amount: number; message: string } | null
  latencyMs: number
  /** set by the client when the proxy could not be reached */
  offline?: boolean
}

export const GUARD_MIN_SCORE = 60

export async function guardPayment(mint: string, amountUsd: number): Promise<GuardDecision> {
  const started = Date.now()
  const usd = Math.max(0.01, Math.round(amountUsd * 100) / 100)
  try {
    const res = await fetch(`${AppConfig.proxyUrl}/guard?mint=${mint}&amount_usd=${usd}`, { headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error(`guard ${res.status}`)
    return (await res.json()) as GuardDecision
  } catch (e) {
    return {
      verdict: 'BLOCK',
      score: 0,
      threshold: GUARD_MIN_SCORE,
      failClosed: true,
      token: null,
      amountUsd: usd,
      tokenAmount: null,
      blocks: [{ code: 'GUARD_UNREACHABLE', detail: `Safety check unavailable (${e instanceof Error ? e.message : 'network'}). Fail-closed: no check, no payment.` }],
      reasons: [],
      metrics: {},
      safeRoute: { asset: 'USDC', mint: MAINNET_USDC_MINT, devnetMint: '', amount: usd, message: `Pay $${usd} in USDC instead.` },
      latencyMs: Date.now() - started,
      offline: true,
    }
  }
}

/** A freshly launched Solana pool token (CoinGecko new_pools): the live "risky" demo candidate. */
export async function getNewLaunchToken(): Promise<{ mint: string; symbol: string } | null> {
  try {
    const res = await fetch(`${AppConfig.proxyUrl}/cg/onchain/networks/solana/new_pools`)
    if (!res.ok) return null
    const body = await res.json()
    for (const p of body?.data ?? []) {
      const id: string | undefined = p?.relationships?.base_token?.data?.id
      const mint = id?.replace(/^solana_/, '')
      if (mint && mint.length >= 32 && !mint.startsWith('So111111')) return { mint, symbol: String(p.attributes?.name ?? '').split(' / ')[0] || 'NEW' }
    }
  } catch {}
  return null
}
