import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { DEVNET_USDC_MINT } from '@/constants/app-config'
import type { PayAsset } from './payment-request'

export type Quote = {
  asset: PayAsset
  /** amount in asset units (SOL or USDC) */
  cryptoAmount: number
  /** base units (lamports / USDC 6dp) */
  baseUnits: bigint
  /** price of 1 asset unit in the request fiat */
  fiatPrice: number
  usdPrice: number
  fetchedAt: number
}

export function makeQuote(asset: PayAsset, fiatAmount: number, fiatPrice: number, usdPrice: number): Quote {
  const cryptoAmount = fiatAmount / fiatPrice
  const decimals = asset === 'SOL' ? 9 : 6
  const baseUnits = BigInt(Math.ceil(cryptoAmount * 10 ** decimals))
  return { asset, cryptoAmount, baseUnits, fiatPrice, usdPrice, fetchedAt: Date.now() }
}

export async function buildPaymentTx(opts: {
  connection: Connection
  payer: PublicKey
  to: PublicKey
  quote: Quote
  memo: string
}) {
  const { connection, payer, to, quote, memo } = opts
  const ixs: TransactionInstruction[] = []
  if (quote.asset === 'SOL') {
    ixs.push(SystemProgram.transfer({ fromPubkey: payer, toPubkey: to, lamports: quote.baseUnits }))
  } else {
    const mint = new PublicKey(DEVNET_USDC_MINT)
    const fromAta = getAssociatedTokenAddressSync(mint, payer)
    const toAta = getAssociatedTokenAddressSync(mint, to, true)
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(payer, toAta, to, mint))
    ixs.push(createTransferCheckedInstruction(fromAta, mint, toAta, payer, quote.baseUnits, 6))
  }
  ixs.push(createMemoInstruction(memo, [payer]))

  const {
    context: { slot: minContextSlot },
    value: latestBlockhash,
  } = await connection.getLatestBlockhashAndContext()
  const message = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: latestBlockhash.blockhash,
    instructions: ixs,
  }).compileToV0Message()
  return { tx: new VersionedTransaction(message), minContextSlot, latestBlockhash }
}

export async function getUsdcBalance(connection: Connection, owner: PublicKey): Promise<number> {
  try {
    const ata = getAssociatedTokenAddressSync(new PublicKey(DEVNET_USDC_MINT), owner)
    const b = await connection.getTokenAccountBalance(ata)
    return Number(b.value.uiAmount ?? 0)
  } catch {
    return 0
  }
}

export const lamportsToSol = (l: number) => l / LAMPORTS_PER_SOL
