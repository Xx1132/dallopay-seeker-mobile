/**
 * Pay-With-Any-Token -> exact USDC settlement.
 *
 * The Worker asks Jupiter for an ExactOut route (<any SPL / Token-2022 token> -> USDC), composes ONE
 * mainnet transaction (swap -> exact USDC TransferChecked to the merchant with a Solana Pay reference
 * key -> DalloPay fee leg for the standard tier -> memo) and dry-runs it with simulateTransaction.
 * The app shows that proof, then settles on devnet with the same rule: the merchant receives the exact
 * USDC amount, tagged with the same reference. Nothing here holds a key.
 */
import { Keypair, PublicKey } from '@solana/web3.js'
import { AppConfig } from '@/constants/app-config'

/** Mirrors proxy/src/settle.js FEE_POLICY (the Worker's /health and /settle answers carry the live values). */
export const FEE_POLICY = { standardBps: 50, vipBps: 0, vipPriorityMicroLamports: 200_000 }

/** Fee vault until a real treasury exists: off-curve address from seed "dallopay-fee-vault" (nobody holds its key). */
export const FEE_VAULT = 'Fupq3VcvuWwXMSLNrgt11AFhH8V5nqoppCuSSEXyFvPr'

export function feeFor(amountUnits: bigint, vip: boolean): bigint {
  const bps = BigInt(vip ? FEE_POLICY.vipBps : FEE_POLICY.standardBps)
  return (amountUnits * bps + 9_999n) / 10_000n
}

/** A fresh Solana Pay reference: a random public key added read-only to the payment instruction. */
export function newReference(): PublicKey {
  return Keypair.generate().publicKey
}

export type SettleQuote = {
  provider: string
  inputMint: string
  inAmount: string
  maxInAmount: string
  outAmount: string
  merchantUsdc: string
  feeUsdc: string
  tier: 'SGT_VIP' | 'STANDARD'
  feeBps: number
  priority: string
  priceImpactPct: number
  slippageBps: number
  route: string[]
}

export type SettleBuild = {
  quote: SettleQuote
  reference: string
  transaction?: string
  bytes?: number
  simulation: {
    network?: string
    simulatedAs?: 'connected_wallet' | 'public_holder_dry_run'
    simPayer?: string
    ok?: boolean
    err?: unknown
    unitsConsumed?: number | null
    merchantUsdcAta?: string
    merchantUsdcDelta?: string | null
    exact?: boolean
    skipped?: string
  }
}

export async function buildSettlement(opts: {
  input: string
  usdc: number
  payer: string
  merchant: string
  reference: string
  vip: boolean
  memo: string
}): Promise<SettleBuild> {
  const res = await fetch(`${AppConfig.proxyUrl}/settle/build`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...opts, usdc: opts.usdc.toFixed(6) }),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.quote) throw new Error(body?.message ?? body?.error ?? `settle ${res.status}`)
  return body as SettleBuild
}

/** Raw base units -> UI amount given decimals (from the CoinGecko onchain token info via /guard). */
export function uiAmount(raw: string, decimals: number | null | undefined): number {
  return Number(raw) / 10 ** (decimals ?? 0)
}
