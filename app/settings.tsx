import { useEffect, useState } from 'react'
import { Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { Button, Card, Chip, ErrorNote, H1, H2, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { AppConfig } from '@/constants/app-config'
import { getProxyHealth } from '@/lib/coingecko'
import { GUARD_MIN_SCORE } from '@/lib/guard'
import { useNetwork } from '@/features/network/use-network'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { usePrices } from '@/hooks/use-prices'
import { COIN_SYMBOL, ensureNotificationPermission, getRateAlert, sendTestNotification, setRateAlert, type RateAlert } from '@/lib/notify'
import { syncRateAlertTask } from '@/lib/rate-alert-task'
import { getSoundEnabled, posFeedback, setSoundEnabled } from '@/lib/feedback'
import { mwaWalletInstalled, WalletHelp } from '@/components/wallet-help'
import { fmtFiat, short } from '@/lib/format'
import type { Fiat } from '@/lib/coingecko'

function Line({ k, v }: { k: string; v: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: C.sub, fontSize: 13 }}>{k}</Text>
      <Text style={{ color: C.text, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' }}>{v}</Text>
    </Row>
  )
}

function Seg({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? C.green : C.border, backgroundColor: on ? C.green + '1F' : C.bg2 }}>
      <Text style={{ color: on ? C.green : C.sub, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </Pressable>
  )
}

export default function SettingsScreen() {
  const router = useRouter()
  const { selectedNetwork } = useNetwork()
  const health = useQuery({ queryKey: ['proxy-health'], queryFn: getProxyHealth })
  const h = health.data
  const prices = usePrices()
  const { account, connect, signMessages } = useMobileWallet()
  const [notifMsg, setNotifMsg] = useState<string | null>(null)
  const [notifErr, setNotifErr] = useState<unknown>(null)
  const [alert, setAlert] = useState<RateAlert | null>(null)
  const [coin, setCoin] = useState<RateAlert['coin']>('solana')
  const [fiat, setFiat] = useState<Fiat>('krw')
  const [direction, setDirection] = useState<RateAlert['direction']>('above')
  const [target, setTarget] = useState('')
  const [bg, setBg] = useState<string | null>(null)
  const [sound, setSound] = useState(true)
  const [mwa, setMwa] = useState<boolean | null>(null)
  const [sign, setSign] = useState<{ state: 'idle' | 'busy' | 'ok'; detail?: string }>({ state: 'idle' })
  const [walletErr, setWalletErr] = useState<unknown>(null)
  const now = prices.data?.[coin]?.[fiat]

  useEffect(() => {
    getRateAlert().then(setAlert)
    getSoundEnabled().then(setSound)
    mwaWalletInstalled().then(setMwa)
  }, [])

  async function armAlert() {
    setNotifErr(null)
    const t = Number(target || (now ? (direction === 'above' ? now * 1.005 : now * 0.995).toFixed(fiat === 'krw' ? 0 : 2) : NaN))
    if (!(t > 0)) return setNotifErr(new Error('Enter a target price'))
    try {
      if (!(await ensureNotificationPermission())) throw new Error('Notifications are off for DalloPay. Allow them in Android Settings to get alerts.')
      const a: RateAlert = { coin, fiat, direction, target: t, createdAt: Date.now() }
      await setRateAlert(a)
      setAlert(a)
      const r = await syncRateAlertTask().catch(() => 'unavailable' as const)
      setBg(r === 'registered' ? 'Background check every ~15 min (Android WorkManager), even with the app closed' : 'Background checks are not available here; the alert is checked while the app is open')
      setTarget(String(t))
    } catch (e) {
      setNotifErr(e)
    }
  }

  async function clearAlert() {
    await setRateAlert(null)
    setAlert(null)
    setBg(null)
    await syncRateAlertTask().catch(() => {})
  }

  async function connectAndSign() {
    setWalletErr(null)
    setSign({ state: 'busy' })
    try {
      const installed = await mwaWalletInstalled()
      setMwa(installed)
      if (installed === false) throw Object.assign(new Error('Found no installed wallet that supports the mobile wallet protocol.'), { code: 'ERROR_WALLET_NOT_FOUND' })
      const addr = account?.address ?? (await connect()).publicKey
      const msg = `DalloPay wallet check · ${new Date().toISOString()}`
      const sig = await signMessages(new TextEncoder().encode(msg))
      setSign({ state: 'ok', detail: `${short(addr.toBase58(), 5)} signed "${msg.slice(0, 26)}…" · ${sig?.length ?? 0}-byte signature` })
      posFeedback('scan')
    } catch (e) {
      setWalletErr(e)
      setSign({ state: 'idle' })
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={28} color={C.text} />
          </Pressable>
          <H1 style={{ fontSize: 22 }}>Settings & About</H1>
          <View style={{ width: 28 }} />
        </Row>

        <Card>
          <H2>Data attribution</H2>
          <Pressable onPress={() => Linking.openURL(AppConfig.coingeckoUrl)} style={{ backgroundColor: C.bg2, borderRadius: R.md, padding: 14, gap: 4, borderWidth: 1, borderColor: C.cg + '55' }}>
            <Text style={{ color: C.cg, fontSize: 18, fontWeight: '900' }}>Powered by CoinGecko API</Text>
            <Text style={{ color: C.sub, fontSize: 12 }}>{AppConfig.coingeckoUrl}</Text>
          </Pressable>
          <Sub>Prices, pools, token safety data and holder data come from the CoinGecko API through the DalloPay proxy (plan shown under Proxy below). The API key exists only on the server; the app holds no key.</Sub>
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Notifications</H2>
            <Chip text="on-device · no push server" icon="notifications" color={C.green} />
          </Row>
          <Sub>Payment-confirmed and payment-received alerts, plus a target-rate alert. Tapping an alert opens Pay-With-Anything.</Sub>
          <Button
            testID="test-notification"
            title="Send test notification"
            icon="notifications-outline"
            onPress={async () => {
              setNotifErr(null)
              try {
                await sendTestNotification()
                setNotifMsg('Sent. Pull down the notification shade and tap it to open Pay-With-Anything.')
              } catch (e) {
                setNotifErr(e)
              }
            }}
          />
          {notifMsg ? <Sub style={{ color: C.green }}>{notifMsg}</Sub> : null}
          <Label>Target-rate alert</Label>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['solana', 'usd-coin', 'seeker'] as const).map((c) => (
              <Seg key={c} on={coin === c} label={COIN_SYMBOL[c]} onPress={() => setCoin(c)} />
            ))}
            {(['krw', 'usd'] as Fiat[]).map((f) => (
              <Seg key={f} on={fiat === f} label={f.toUpperCase()} onPress={() => setFiat(f)} />
            ))}
            {(['above', 'below'] as const).map((d) => (
              <Seg key={d} on={direction === d} label={d === 'above' ? '≥ above' : '≤ below'} onPress={() => setDirection(d)} />
            ))}
          </Row>
          <Row style={{ gap: 8 }}>
            <TextInput
              testID="alert-target"
              value={target}
              onChangeText={(t) => setTarget(t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder={now ? `now ${fmtFiat(now, fiat)}` : 'target price'}
              placeholderTextColor={C.dim}
              style={{ flex: 1, height: 44, borderRadius: R.sm, backgroundColor: C.bg2, color: C.text, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border }}
            />
            <Button testID="arm-alert" title="Arm" icon="alarm-outline" variant="dark" style={{ height: 44 }} onPress={armAlert} />
          </Row>
          <Sub style={{ fontSize: 12 }}>
            {alert
              ? `Armed: ${COIN_SYMBOL[alert.coin]} ${alert.direction === 'above' ? '≥' : '≤'} ${fmtFiat(alert.target, alert.fiat)} (now ${prices.data?.[alert.coin]?.[alert.fiat] ? fmtFiat(prices.data[alert.coin][alert.fiat], alert.fiat) : '…'}). Fires once.`
              : `No alert armed. Empty target = 0.5% ${direction} the current price (${now ? fmtFiat(now, fiat) : '…'}).`}
          </Sub>
          {bg ? <Sub style={{ fontSize: 12 }}>{bg}</Sub> : null}
          {alert ? <Button title="Clear alert" icon="close" variant="ghost" style={{ height: 44 }} onPress={clearAlert} /> : null}
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: C.sub }}>POS sounds (chime · block · offline)</Text>
            <Switch value={sound} onValueChange={(v) => { setSound(v); setSoundEnabled(v).then(() => v && posFeedback('paid')) }} trackColor={{ true: C.green }} />
          </Row>
          <ErrorNote error={notifErr} />
          <PoweredByCoinGecko compact />
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Wallet check</H2>
            <Chip text={mwa === null ? 'MWA · Android only' : mwa ? 'MWA wallet found' : 'no MWA wallet'} icon="wallet" color={mwa ? C.green : mwa === false ? C.amber : C.sub} />
          </Row>
          <Sub>Connects through Mobile Wallet Adapter and signs a short text message. No transaction, no funds.</Sub>
          <Button testID="connect-sign" title={sign.state === 'ok' ? 'Signed ✓ · run again' : 'Connect & Sign'} icon="finger-print" loading={sign.state === 'busy'} onPress={connectAndSign} />
          {sign.state === 'ok' ? <Sub style={{ color: C.green, fontSize: 12 }}>{sign.detail}</Sub> : null}
          <WalletHelp error={walletErr} onRetry={connectAndSign} />
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Rug-Pull Circuit Breaker</H2>
            <Chip text="fail-closed" icon="flash-off" color={C.red} />
          </Row>
          <Line k="Pass mark" v={`score ≥ ${GUARD_MIN_SCORE} / 100`} />
          <Line k="Below the mark" v="blocked + USDC safe route" />
          <Line k="No data / proxy down" v="blocked" />
          <Line k="Checks" v="liquidity · slippage · 1h/24h moves · pool age · mint/freeze · honeypot · top 10 · sell flow" />
        </Card>

        <Card>
          <H2>Proxy</H2>
          <Line k="URL" v={AppConfig.proxyUrl.replace('https://', '')} />
          <Line k="CoinGecko" v={h ? (h.coingecko.ok ? `online · ${h.coingecko.plan ?? 'analyst'}` : `key ${h.coingecko.keyConfigured ? 'rejected' : 'missing'}`) : 'checking…'} />
          <Line k="Seeker RPC" v={h?.seekerVerifier ? `${h.seekerVerifier.mainnetRpc} · ${h.seekerVerifier.rpcCount ?? '?'} endpoints` : '…'} />
          <Line k="Latency" v={h ? `${h.latencyMs} ms` : '…'} />
        </Card>

        <Card>
          <H2>Integrations</H2>
          <Label>Deep links</Label>
          <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 11 }}>{'dallopay://pay?to=…&amount=…&currency=krw&paywith=<mint>'}</Text>
          <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 11 }}>{'dallopay://guard?mint=<mint>&amount_usd=12'}</Text>
          <Label>Agent API (dallopay-coingecko-agent compatible)</Label>
          <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 11 }}>GET /api/risk · POST /api/guard · GET /api/policy</Text>
        </Card>

        <Card>
          <H2>App</H2>
          <Line k="Version" v={Constants.expoConfig?.version ?? '1.0.0'} />
          <Line k="Network" v={`Solana ${selectedNetwork.label}`} />
          <Line k="Wallet" v="Mobile Wallet Adapter" />
        </Card>
        <PoweredByCoinGecko />
      </ScrollView>
    </SafeAreaView>
  )
}
