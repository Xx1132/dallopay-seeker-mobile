import type { Fiat } from './coingecko'

export function fmtFiat(n: number, cur: Fiat | 'token' | string): string {
  if (!Number.isFinite(n)) return '-'
  if (cur === 'krw') return `₩${Math.round(n).toLocaleString('en-US')}`
  if (cur === 'usd') return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 6 : 2 })}`
  return n.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

export function fmtCrypto(n: number, asset: string): string {
  const dp = asset === 'SOL' ? 6 : asset === 'USDC' ? 2 : 4
  return `${n.toLocaleString('en-US', { minimumFractionDigits: Math.min(dp, 2), maximumFractionDigits: dp })} ${asset}`
}

export function fmtPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '-'
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}%`
}

export function fmtUsdSmall(n: number): string {
  if (!Number.isFinite(n)) return '-'
  if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  if (n >= 0.01) return `$${n.toFixed(4)}`
  return `$${n.toPrecision(3)}`
}

export function short(addr: string, n = 4) {
  return addr.length > 2 * n + 3 ? `${addr.slice(0, n)}…${addr.slice(-n)}` : addr
}
