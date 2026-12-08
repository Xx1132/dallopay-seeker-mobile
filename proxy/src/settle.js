/**
 * Pay-With-Any-Token -> exact-USDC merchant settlement (Jupiter + Solana Pay reference).
 *
 *   GET  /settle/quote?input=<mint>&usdc=<merchant USDC>&vip=0|1
 *        Jupiter ExactOut quote: how much of <input> buys exactly (merchant USDC + DalloPay fee).
 *   POST /settle/build {input, usdc, payer, merchant, reference, memo?, vip?}
 *        Builds ONE mainnet v0 transaction:
 *          [compute budget] -> Jupiter ExactOut swap (input -> payer's USDC ATA)
 *          -> create merchant USDC ATA (idempotent) -> TransferChecked EXACT usdc to merchant
 *             (Solana Pay reference appended as a read-only key) -> fee leg (standard tier) -> memo
 *        and dry-runs it with simulateTransaction (sigVerify:false). Returns the unsigned
 *        transaction for the payer plus the simulated USDC delta of the merchant's account.
 *
 * Nothing is signed or sent here. The Worker never holds a key; the wallet signs via MWA.
 */
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const WSOL = 'So11111111111111111111111111111111111111112'
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const JUP = 'https://lite-api.jup.ag/swap/v1'

/** DalloPay fee schedule. Seeker Genesis Token holders (SIWS-verified) pay 0 and get priority. */
export const FEE_POLICY = {
  standardBps: 50, // 0.5% on top of the bill, paid by the customer, merchant still gets the exact amount
  vipBps: 0,
  vipPriorityMicroLamports: 200_000, // compute-unit price for VIP "priority settlement"
  extraComputeUnits: 80_000, // our ATA + transfer + memo legs on top of Jupiter's swap estimate
}

/**
 * Public wallets that hold each input token on mainnet, used ONLY to dry-run (simulate, never sign)
 * the composed transaction when the connected wallet has no mainnet balance (e.g. the devnet demo).
 * Found from recent on-chain transfers; balances change, so a failed dry run is reported, not hidden.
 */
const DRY_RUN_HOLDERS = {
  [WSOL]: 'GA6653eGabw4QCfMjVAin2e9283opW96ZfXi7TTjmnYG',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'GA6653eGabw4QCfMjVAin2e9283opW96ZfXi7TTjmnYG', // BONK
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: 'C1oVomP6h1TbAyP9KETVFFhgVYXw2KrUsnLvwDQSC5r9', // WIF
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: '91htB56CT49RySMprHXmqPG8NiZ2afLjvy2Ms1oCdtHm', // SKR
}

/** Fee vault: an off-curve address derived from seed 'dallopay-fee-vault' (nobody holds its key) used
 *  until a real treasury is set with the DALLOPAY_FEE_WALLET var. Fine for dry runs; set the var before mainnet. */
const DEFAULT_FEE_WALLET = 'Fupq3VcvuWwXMSLNrgt11AFhH8V5nqoppCuSSEXyFvPr'

const isKey = (s) => {
  try {
    return new PublicKey(s).toBase58() === s
  } catch {
    return false
  }
}

export function feeUnits(usdcUnits, vip) {
  const bps = vip ? FEE_POLICY.vipBps : FEE_POLICY.standardBps
  return (usdcUnits * BigInt(bps) + 9_999n) / 10_000n // round the fee up to the micro-USDC
}

function toUnits(usdc) {
  const n = Number(usdc)
  if (!Number.isFinite(n) || n <= 0 || n > 10_000) return null
  return BigInt(Math.round(n * 1e6))
}

async function jupQuote(input, outUnits, slippageBps = 50) {
  const q = new URLSearchParams({
    inputMint: input,
    outputMint: USDC_MINT,
    amount: String(outUnits),
    swapMode: 'ExactOut',
    slippageBps: String(slippageBps),
    restrictIntermediateTokens: 'true',
  })
  const res = await fetch(`${JUP}/quote?${q}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) })
  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.inAmount) throw Object.assign(new Error(body?.error ?? `jupiter quote ${res.status}`), { status: 502 })
  return body
}

function summarize(quote, merchantUnits, fee, vip) {
  return {
    provider: 'Jupiter (lite-api.jup.ag/swap/v1, ExactOut)',
    inputMint: quote.inputMint,
    inAmount: quote.inAmount,
    maxInAmount: quote.otherAmountThreshold,
    outAmount: quote.outAmount,
    merchantUsdc: (Number(merchantUnits) / 1e6).toFixed(6),
    feeUsdc: (Number(fee) / 1e6).toFixed(6),
    tier: vip ? 'SGT_VIP' : 'STANDARD',
    feeBps: vip ? FEE_POLICY.vipBps : FEE_POLICY.standardBps,
    priority: vip ? `${FEE_POLICY.vipPriorityMicroLamports} µlamports/CU` : 'none',
    priceImpactPct: Number(quote.priceImpactPct ?? 0),
    slippageBps: quote.slippageBps,
    route: (quote.routePlan ?? []).map((r) => r?.swapInfo?.label).filter(Boolean),
    contextSlot: quote.contextSlot ?? null,
  }
}

export async function settleQuote(params) {
  const input = params.get('input')
  const units = toUnits(params.get('usdc'))
  const vip = params.get('vip') === '1'
  if (!input || !isKey(input)) return { status: 400, body: { error: 'bad_input_mint' } }
  if (!units) return { status: 400, body: { error: 'bad_usdc_amount' } }
  if (input === USDC_MINT) return { status: 200, body: { direct: true, merchantUsdc: (Number(units) / 1e6).toFixed(6) } }
  const fee = feeUnits(units, vip)
  const quote = await jupQuote(input, units + fee)
  return { status: 200, body: { quote: summarize(quote, units, fee, vip), quoteResponse: quote } }
}

const ix = (i) =>
  new TransactionInstruction({
    programId: new PublicKey(i.programId),
    keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(i.data, 'base64'),
  })

async function rpcCall(endpoints, method, params) {
  let last
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(9000),
      })
      const j = await res.json().catch(() => null)
      if (j && !j.error && res.ok) return j.result
      last = new Error(`${new URL(url).host} ${res.status} ${JSON.stringify(j?.error ?? '').slice(0, 120)}`)
    } catch (e) {
      last = e
    }
  }
  throw Object.assign(new Error(`mainnet rpc: ${last?.message ?? last}`), { status: 503 })
}

function tokenAmount(base64) {
  if (!base64) return 0n
  const b = Buffer.from(base64, 'base64')
  return b.length >= 72 ? b.readBigUInt64LE(64) : 0n
}

async function hasBalance(endpoints, owner, mint, need) {
  if (mint === WSOL) {
    const lamports = await rpcCall(endpoints, 'getBalance', [owner]).then((r) => BigInt(r.value)).catch(() => 0n)
    return lamports > need + 10_000_000n
  }
  const r = await rpcCall(endpoints, 'getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }]).catch(() => null)
  const total = (r?.value ?? []).reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n)
  return total >= need
}

export async function settleBuild(body, env, rpcEndpoints) {
  const { input, payer, merchant, reference } = body ?? {}
  const units = toUnits(body?.usdc)
  const vip = Boolean(body?.vip)
  if (![input, payer, merchant, reference].every((k) => typeof k === 'string' && isKey(k))) return { status: 400, body: { error: 'bad_keys' } }
  if (!units) return { status: 400, body: { error: 'bad_usdc_amount' } }
  if (input === USDC_MINT) return { status: 400, body: { error: 'use_direct_usdc_transfer' } }

  const fee = feeUnits(units, vip)
  const quote = await jupQuote(input, units + fee)

  // Who the dry run is simulated as: the connected wallet if it holds the input on mainnet,
  // otherwise a public holder (read-only simulation; nothing is signed for anyone).
  const payerFunded = await hasBalance(rpcEndpoints, payer, input, BigInt(quote.otherAmountThreshold))
  const simPayer = payerFunded ? payer : DRY_RUN_HOLDERS[input]
  if (!simPayer) return { status: 200, body: { quote: summarize(quote, units, fee, vip), simulation: { skipped: 'no_dry_run_holder_for_this_token' } } }

  const build = async (owner) => {
    const res = await fetch(`${JUP}/swap-instructions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quoteResponse: quote, userPublicKey: owner, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }),
      signal: AbortSignal.timeout(12_000),
    })
    const si = await res.json().catch(() => null)
    if (!res.ok || !si?.swapInstruction) throw Object.assign(new Error(si?.error ?? `jupiter swap-instructions ${res.status}`), { status: 502 })

    const ownerKey = new PublicKey(owner)
    const usdc = new PublicKey(USDC_MINT)
    const merchantKey = new PublicKey(merchant)
    const payerAta = getAssociatedTokenAddressSync(usdc, ownerKey)
    const merchantAta = getAssociatedTokenAddressSync(usdc, merchantKey, true)

    // Compute budget: Jupiter's simulated limit + our legs; VIP gets a priority price.
    let limit = 400_000
    for (const c of si.computeBudgetInstructions ?? []) {
      const d = Buffer.from(c.data, 'base64')
      if (d[0] === 2) limit = d.readUInt32LE(1)
    }
    const budget = [ComputeBudgetProgram.setComputeUnitLimit({ units: Math.min(1_400_000, limit + FEE_POLICY.extraComputeUnits) })]
    if (vip) budget.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: FEE_POLICY.vipPriorityMicroLamports }))

    const pay = createTransferCheckedInstruction(payerAta, usdc, merchantAta, ownerKey, units, 6)
    pay.keys.push({ pubkey: new PublicKey(reference), isSigner: false, isWritable: false }) // Solana Pay reference
    const legs = [
      ...budget,
      ...(si.setupInstructions ?? []).map(ix),
      ix(si.swapInstruction),
      ...(si.cleanupInstruction ? [ix(si.cleanupInstruction)] : []),
      createAssociatedTokenAccountIdempotentInstruction(ownerKey, merchantAta, merchantKey, usdc),
      pay,
    ]
    if (fee > 0n) {
      const vault = new PublicKey(isKey(env.DALLOPAY_FEE_WALLET ?? '') ? env.DALLOPAY_FEE_WALLET : DEFAULT_FEE_WALLET)
      const vaultAta = getAssociatedTokenAddressSync(usdc, vault, true)
      legs.push(createAssociatedTokenAccountIdempotentInstruction(ownerKey, vaultAta, vault, usdc))
      legs.push(createTransferCheckedInstruction(payerAta, usdc, vaultAta, ownerKey, fee, 6))
    }
    const memo = String(body.memo ?? 'DalloPay').slice(0, 120)
    legs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(memo, 'utf8') }))

    const altKeys = si.addressLookupTableAddresses ?? []
    const alts = altKeys.length
      ? (await rpcCall(rpcEndpoints, 'getMultipleAccounts', [altKeys, { encoding: 'base64' }])).value
          .map((a, i) =>
            a ? new AddressLookupTableAccount({ key: new PublicKey(altKeys[i]), state: AddressLookupTableAccount.deserialize(Buffer.from(a.data[0], 'base64')) }) : null,
          )
          .filter(Boolean)
      : []
    const { value: bh } = await rpcCall(rpcEndpoints, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
    const msg = new TransactionMessage({ payerKey: ownerKey, recentBlockhash: bh.blockhash, instructions: legs }).compileToV0Message(alts)
    const tx = new VersionedTransaction(msg)
    return { tx, merchantAta, lastValidBlockHeight: bh.lastValidBlockHeight }
  }

  const forPayer = await build(payer)
  const sim = simPayer === payer ? forPayer : await build(simPayer)
  const serialized = Buffer.from(sim.tx.serialize()).toString('base64')
  const merchantAta = sim.merchantAta.toBase58()
  const pre = await rpcCall(rpcEndpoints, 'getAccountInfo', [merchantAta, { encoding: 'base64' }]).catch(() => null)
  const s = await rpcCall(rpcEndpoints, 'simulateTransaction', [
    serialized,
    { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed', accounts: { addresses: [merchantAta], encoding: 'base64' } },
  ])
  const before = tokenAmount(pre?.value?.data?.[0])
  const after = tokenAmount(s.value?.accounts?.[0]?.data?.[0])
  const delta = s.value?.err ? null : after - before

  return {
    status: 200,
    body: {
      quote: summarize(quote, units, fee, vip),
      reference,
      transaction: Buffer.from(forPayer.tx.serialize()).toString('base64'), // unsigned, for the payer to sign via MWA on mainnet
      bytes: forPayer.tx.serialize().length,
      simulation: {
        network: 'solana:mainnet',
        simulatedAs: simPayer === payer ? 'connected_wallet' : 'public_holder_dry_run',
        simPayer,
        ok: !s.value?.err,
        err: s.value?.err ?? null,
        unitsConsumed: s.value?.unitsConsumed ?? null,
        merchantUsdcAta: merchantAta,
        merchantUsdcDelta: delta === null ? null : (Number(delta) / 1e6).toFixed(6),
        exact: delta === units,
        logsTail: (s.value?.logs ?? []).slice(-4),
      },
    },
  }
}
