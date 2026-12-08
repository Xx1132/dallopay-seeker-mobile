/**
 * DalloPay payment request — what a merchant QR code or NFC tag carries.
 *
 *   dallopay://pay?to=<merchant pubkey>&amount=15000&currency=krw&asset=SOL&label=Seoul%20Coffee&memo=order-1042
 *   …&paywith=<SPL mint>   "Pay-With-Anything": the customer pays with a long-tail token, gated by the
 *                          Rug-Pull Circuit Breaker (score >= 60 or the payment is blocked).
 *
 * The amount is in FIAT (KRW / USD). The customer's phone converts it to SOL / USDC at the live
 * CoinGecko rate at the moment of payment. Solana Pay `solana:` URLs are accepted too.
 */
import { PublicKey } from '@solana/web3.js'
import type { Fiat } from './coingecko'

export type PayAsset = 'SOL' | 'USDC'

export type PaymentRequest = {
  to: string
  amount: number
  currency: Fiat | 'token'
  asset: PayAsset
  label?: string
  memo?: string
  /** Optional SPL mint the merchant wants scanned before paying */
  token?: string
  /** Pay-With-Anything: SPL mint the customer wants to pay with (guarded by the Circuit Breaker) */
  paywith?: string
}

export type Scanned =
  | { kind: 'payment'; request: PaymentRequest }
  | { kind: 'token'; mint: string }
  | { kind: 'invalid'; reason: string }

export function isPublicKey(s: string): boolean {
  try {
    return new PublicKey(s).toBase58() === s
  } catch {
    return false
  }
}

function parseQuery(q: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of q.split('&')) {
    if (!part) continue
    const [k, v = ''] = part.split('=')
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '))
  }
  return out
}

export function parseScanned(raw: string): Scanned {
  const text = raw.trim()
  if (!text) return { kind: 'invalid', reason: 'Empty code' }

  // DalloPay request
  const m = text.match(/^dallopay:\/{0,2}pay\??(.*)$/i)
  if (m) {
    const p = parseQuery(m[1] ?? '')
    const amount = Number(p.amount)
    if (!p.to || !isPublicKey(p.to)) return { kind: 'invalid', reason: 'Merchant address is missing or invalid' }
    if (!Number.isFinite(amount) || amount <= 0) return { kind: 'invalid', reason: 'Amount is missing' }
    const currency = (p.currency ?? 'krw').toLowerCase()
    const asset = (p.asset ?? 'SOL').toUpperCase()
    return {
      kind: 'payment',
      request: {
        to: p.to,
        amount,
        currency: currency === 'usd' ? 'usd' : currency === 'krw' ? 'krw' : 'krw',
        asset: asset === 'USDC' ? 'USDC' : 'SOL',
        label: p.label,
        memo: p.memo,
        token: p.token && isPublicKey(p.token) ? p.token : undefined,
        paywith: p.paywith && isPublicKey(p.paywith) ? p.paywith : undefined,
      },
    }
  }

  // Solana Pay transfer request: solana:<recipient>?amount=<token units>&spl-token=<mint>&label=&memo=
  const sp = text.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})\??(.*)$/)
  if (sp) {
    const p = parseQuery(sp[2] ?? '')
    const amount = Number(p.amount ?? 0)
    return {
      kind: 'payment',
      request: {
        to: sp[1],
        amount: amount > 0 ? amount : 0.01,
        currency: 'token',
        asset: p['spl-token'] ? 'USDC' : 'SOL',
        label: p.label,
        memo: p.memo,
      },
    }
  }

  // Bare address => "Scan before you buy" token check
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text) && isPublicKey(text)) return { kind: 'token', mint: text }

  return { kind: 'invalid', reason: 'Not a DalloPay, Solana Pay or token-address QR' }
}

export function buildPaymentUrl(r: PaymentRequest): string {
  const q = new URLSearchParams()
  q.set('to', r.to)
  q.set('amount', String(r.amount))
  q.set('currency', r.currency)
  q.set('asset', r.asset)
  if (r.label) q.set('label', r.label)
  if (r.memo) q.set('memo', r.memo)
  if (r.token) q.set('token', r.token)
  if (r.paywith) q.set('paywith', r.paywith)
  return `dallopay://pay?${q.toString()}`
}

export function requestToParams(r: PaymentRequest): Record<string, string> {
  const o: Record<string, string> = { to: r.to, amount: String(r.amount), currency: r.currency, asset: r.asset }
  if (r.label) o.label = r.label
  if (r.memo) o.memo = r.memo
  if (r.token) o.token = r.token
  if (r.paywith) o.paywith = r.paywith
  return o
}
