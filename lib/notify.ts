/**
 * Local notifications (expo-notifications). Nothing is sent to a server: every notification is
 * scheduled on the phone, so no push token or account is involved.
 *
 *   payments channel   "Paid ₩12,000 to Seoul Coffee"   after the payment is confirmed on Solana
 *   alerts channel     "SOL reached ₩250,000"            target-rate alert (foreground + background task)
 *
 * Every notification carries `data.route = { pathname, params }`. Tapping it opens that screen
 * (see useNotificationRouting in app/_layout.tsx); rate alerts and the test notification open the
 * Pay-With-Anything checkout.
 */
import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { DEMO_MERCHANT, PAY_WITH_TOKENS } from '@/constants/app-config'
import { requestToParams, type PaymentRequest } from '@/lib/payment-request'
import { loadHistory } from '@/lib/history'
import { fmtFiat } from '@/lib/format'
import type { Fiat } from '@/lib/coingecko'

export type Route = { pathname: '/pay' | '/guard' | '/' | '/settings'; params?: Record<string, string> }

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let channelsReady: Promise<void> | null = null
function ensureChannels() {
  if (Platform.OS !== 'android') return Promise.resolve()
  channelsReady ??= Promise.all([
    Notifications.setNotificationChannelAsync('payments', {
      name: 'Payments',
      description: 'Confirmed payments and payments received',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 120, 80, 120],
      lightColor: '#14F195',
    }),
    Notifications.setNotificationChannelAsync('alerts', {
      name: 'Rate alerts',
      description: 'Your target SOL / USDC / SKR rates',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 120, 250],
      lightColor: '#9945FF',
    }),
  ]).then(() => undefined)
  return channelsReady
}

/** Asks for POST_NOTIFICATIONS (Android 13+) once; true when notifications can be shown. */
export async function ensureNotificationPermission(): Promise<boolean> {
  await ensureChannels().catch(() => {})
  const now = await Notifications.getPermissionsAsync()
  if (now.granted) return true
  if (!now.canAskAgain) return false
  const asked = await Notifications.requestPermissionsAsync()
  return asked.granted
}

async function show(channel: 'payments' | 'alerts', title: string, body: string, route: Route) {
  if (!(await ensureNotificationPermission()))
    throw new Error('Notifications are off for DalloPay. Turn them on in Android Settings → Apps → DalloPay Seeker.')
  return Notifications.scheduleNotificationAsync({
    content: { title, body, data: { route }, sound: true, color: '#14F195' },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  })
}

export function notifyPaymentConfirmed(p: { amountLabel: string; to: string; crypto: string; signature: string }) {
  return show('payments', `Paid ${p.amountLabel} ✓`, `${p.crypto} to ${p.to} · confirmed on Solana`, { pathname: '/' })
}

export function notifyPaymentReceived(p: { amountLabel: string; from?: string; label?: string }) {
  return show(
    'payments',
    `Received ${p.amountLabel} ✓`,
    `${p.label ?? 'Payment'} found on-chain by its Solana Pay reference${p.from ? ` · from ${p.from}` : ''}`,
    { pathname: '/' },
  )
}

/** The checkout a rate alert opens: pay the last merchant again, or the demo merchant, with BONK (guarded). */
export async function payWithAnythingRoute(): Promise<Route> {
  const last = (await loadHistory().catch(() => []))[0]
  const bonk = PAY_WITH_TOKENS[0]
  const req: PaymentRequest = last
    ? {
        to: last.merchant,
        amount: last.fiatAmount,
        currency: last.currency,
        asset: 'USDC',
        label: last.label,
        memo: `ALERT-${Date.now().toString(36).slice(-5).toUpperCase()}`,
        paywith: bonk.mint,
      }
    : {
        to: DEMO_MERCHANT,
        amount: 12000,
        currency: 'krw',
        asset: 'USDC',
        label: 'Seoul Coffee · Pay-With-Anything',
        memo: 'DLP-ALERT',
        paywith: bonk.mint,
      }
  return { pathname: '/pay', params: requestToParams(req) }
}

export async function sendTestNotification() {
  const route = await payWithAnythingRoute()
  return show(
    'alerts',
    'DalloPay test alert 🔔',
    'Tap to open Pay-With-Anything: pay with BONK, checked by the Rug-Pull Circuit Breaker first.',
    route,
  )
}

// ── target-rate alerts ───────────────────────────────────────────────────────────────────────────

export type RateAlert = {
  coin: 'solana' | 'usd-coin' | 'seeker'
  fiat: Fiat
  direction: 'above' | 'below'
  target: number
  createdAt: number
}
const ALERT_KEY = 'dallopay.rate-alert.v1'
export const COIN_SYMBOL = { solana: 'SOL', 'usd-coin': 'USDC', seeker: 'SKR' } as const

export async function getRateAlert(): Promise<RateAlert | null> {
  const raw = await AsyncStorage.getItem(ALERT_KEY).catch(() => null)
  return raw ? (JSON.parse(raw) as RateAlert) : null
}

export async function setRateAlert(a: RateAlert | null) {
  if (a) await AsyncStorage.setItem(ALERT_KEY, JSON.stringify(a))
  else await AsyncStorage.removeItem(ALERT_KEY)
}

export function alertHit(a: RateAlert, price: number | undefined): boolean {
  if (!price || !Number.isFinite(price)) return false
  return a.direction === 'above' ? price >= a.target : price <= a.target
}

/**
 * Checks the armed alert against a price. On a hit it notifies once and disarms (one-shot), so a
 * foreground check and the background task never notify twice for the same alert.
 */
export async function checkRateAlert(prices: Record<string, Record<string, number>> | undefined): Promise<boolean> {
  const a = await getRateAlert()
  if (!a) return false
  const price = prices?.[a.coin]?.[a.fiat]
  if (!alertHit(a, price)) return false
  await setRateAlert(null)
  const sym = COIN_SYMBOL[a.coin]
  await show(
    'alerts',
    `${sym} ${a.direction === 'above' ? 'reached' : 'fell to'} ${fmtFiat(price!, a.fiat)}`,
    `Your target was ${a.direction === 'above' ? '≥' : '≤'} ${fmtFiat(a.target, a.fiat)}. Tap to pay with anything at this rate. Powered by CoinGecko API`,
    await payWithAnythingRoute(),
  )
  return true
}
