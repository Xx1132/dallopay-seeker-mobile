import {
  ComputeBudgetProgram,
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
import { FEE_VAULT } from './settle'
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
  /** Solana Pay reference: added read-only to the merchant transfer so the merchant can find this payment */
  reference?: PublicKey
  /** DalloPay fee in the asset's base units (0 for SGT VIP); paid on top, the merchant gets the exact amount */
  feeUnits?: bigint
  /** compute-unit price for SGT VIP "priority settlement" */
  priorityMicroLamports?: number
}) {
  const { connection, payer, to, quote, memo, reference, feeUnits = 0n, priorityMicroLamports } = opts
  const ixs: TransactionInstruction[] = []
  if (priorityMicroLamports) {
    ixs.push(ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }))
    ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityMicroLamports }))
  }
  const vault = new PublicKey(FEE_VAULT)
  if (quote.asset === 'SOL') {
    const pay = SystemProgram.transfer({ fromPubkey: payer, toPubkey: to, lamports: quote.baseUnits })
    if (reference) pay.keys.push({ pubkey: reference, isSigner: false, isWritable: false })
    ixs.push(pay)
    if (feeUnits > 0n) ixs.push(SystemProgram.transfer({ fromPubkey: payer, toPubkey: vault, lamports: feeUnits }))
  } else {
    const mint = new PublicKey(DEVNET_USDC_MINT)
    const fromAta = getAssociatedTokenAddressSync(mint, payer)
    const toAta = getAssociatedTokenAddressSync(mint, to, true)
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(payer, toAta, to, mint))
    const pay = createTransferCheckedInstruction(fromAta, mint, toAta, payer, quote.baseUnits, 6)
    if (reference) pay.keys.push({ pubkey: reference, isSigner: false, isWritable: false })
    ixs.push(pay)
    if (feeUnits > 0n) {
      const vaultAta = getAssociatedTokenAddressSync(mint, vault, true)
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(payer, vaultAta, vault, mint))
      ixs.push(createTransferCheckedInstruction(fromAta, mint, vaultAta, payer, feeUnits, 6))
    }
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
