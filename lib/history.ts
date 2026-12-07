import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Fiat } from './coingecko'
import type { PayAsset } from './payment-request'

export type PaymentRecord = {
  signature: string
  ts: number
  merchant: string
  label?: string
  fiatAmount: number
  currency: Fiat | 'token'
  asset: PayAsset
  cryptoAmount: number
  /** USD price of 1 asset unit at payment time (for spend-PnL) */
  usdPriceAtPay: number
  cluster: string
}

const KEY = 'dallopay.history.v1'

export async function loadHistory(): Promise<PaymentRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as PaymentRecord[]) : []
  } catch {
    return []
  }
}

export async function addPayment(r: PaymentRecord) {
  const list = await loadHistory()
  list.unshift(r)
  await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)))
}

/** What the crypto you spent is worth now vs when you paid. Positive = you paid "expensive" coins. */
export function spendPnlUsd(r: PaymentRecord, usdNow: number) {
  return r.cryptoAmount * (usdNow - r.usdPriceAtPay)
}
