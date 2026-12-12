/**
 * Reads what the connected wallet holds, for the Pay-With-Anything ranking (v1.4).
 *
 *   cluster  SOL and every fungible SPL / Token-2022 balance on the payment network (Devnet in this
 *            build): these are spendable right now. Devnet USDC is checked as mainnet USDC by the guard.
 *   mainnet  the same address's fungible SPL balances on Solana mainnet, read-only from the phone (the
 *            same public nodes as the on-device SGT read). A long-tail token held there is paid through
 *            the Jupiter ExactOut route (mainnet dry-run) and settles the merchant in exact USDC.
 *
 * NFTs (amount 1, decimals 0), such as the Seeker Genesis Token, are not payment options and are skipped.
 * A read that fails returns what it has: the ranking still shows the quick picks and SOL / USDC.
 */
import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { DEVNET_USDC_MINT, MAINNET_USDC_MINT, PAY_WITH_TOKENS, SKR_MINT, WSOL_MINT } from '@/constants/app-config'
import { MAINNET_RPCS } from '@/lib/sgt'
import { Holding, isFungible } from '@/lib/token-ranking'

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const KNOWN: Record<string, string> = {
  [MAINNET_USDC_MINT]: 'USDC',
  [DEVNET_USDC_MINT]: 'USDC',
  [WSOL_MINT]: 'SOL',
  [SKR_MINT]: 'SKR',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  ...Object.fromEntries(PAY_WITH_TOKENS.map((t) => [t.mint, t.label])),
}

type ParsedInfo = {
  mint: string
  tokenAmount: { amount: string; decimals: number; uiAmount: number | null; uiAmountString?: string }
}

/** The mint the Circuit Breaker is asked about: SOL as wrapped SOL, devnet USDC as the mainnet USDC it stands for. */
export function guardMintOf(h: Holding): string {
  if (h.settle === 'SOL') return WSOL_MINT
  if (h.settle === 'USDC' || h.mint === DEVNET_USDC_MINT) return MAINNET_USDC_MINT
  return h.mint
}

function toHolding(info: ParsedInfo, source: Holding['source']): Holding | null {
  const { amount, decimals } = info.tokenAmount
  if (!isFungible(amount, decimals)) return null
  const ui = Number(info.tokenAmount.uiAmountString ?? info.tokenAmount.uiAmount ?? 0)
  if (!(ui > 0)) return null
  const usdc = info.mint === DEVNET_USDC_MINT || info.mint === MAINNET_USDC_MINT
  return {
    mint: info.mint,
    symbol: KNOWN[info.mint] ?? `${info.mint.slice(0, 4)}…`,
    amount: ui,
    decimals,
    source,
    settle: source === 'cluster' && usdc ? 'USDC' : undefined,
  }
}

/** SOL + fungible SPL balances on the payment network. SOL and USDC are always listed (0 if empty). */
export async function readClusterHoldings(connection: Connection, owner: PublicKey): Promise<Holding[]> {
  const [lamports, ...programs] = await Promise.allSettled([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, { programId: new PublicKey(TOKEN_PROGRAM) }),
    connection.getParsedTokenAccountsByOwner(owner, { programId: new PublicKey(TOKEN_2022) }),
  ])
  const out: Holding[] = [
    {
      mint: WSOL_MINT,
      symbol: 'SOL',
      amount: lamports.status === 'fulfilled' ? lamports.value / LAMPORTS_PER_SOL : 0,
      decimals: 9,
      source: 'cluster',
      settle: 'SOL',
    },
  ]
  for (const p of programs) {
    if (p.status !== 'fulfilled') continue
    for (const a of p.value.value) {
      const h = toHolding(a.account.data.parsed.info as ParsedInfo, 'cluster')
      if (h) out.push(h)
    }
  }
  if (!out.some((h) => h.settle === 'USDC'))
    out.push({ mint: DEVNET_USDC_MINT, symbol: 'USDC', amount: 0, decimals: 6, source: 'cluster', settle: 'USDC' })
  return out
}

/** The same address's fungible SPL balances on mainnet (read-only, public nodes, phone network). */
export async function readMainnetHoldings(owner: string): Promise<Holding[]> {
  const out: Holding[] = []
  await Promise.all(
    [TOKEN_PROGRAM, TOKEN_2022].map(async (programId) => {
      for (const url of MAINNET_RPCS) {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'getTokenAccountsByOwner',
              params: [owner, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' }],
            }),
          })
          const j = await res.json()
          if (!res.ok || j.error) continue
          for (const a of j.result?.value ?? []) {
            const h = toHolding(a.account.data.parsed.info as ParsedInfo, 'mainnet')
            if (h) out.push(h)
          }
          return
        } catch {}
      }
    }),
  )
  return out
}

/** Quick picks the wallet may not hold, so a new wallet still sees how each token would grade. */
export function quickPicks(newLaunch?: { mint: string; symbol: string } | null): Holding[] {
  return [...PAY_WITH_TOKENS.map((t) => ({ mint: t.mint, symbol: t.label })), ...(newLaunch ? [newLaunch] : [])].map(
    (t) => ({ ...t, amount: 0, decimals: 0, source: 'none' as const }),
  )
}
