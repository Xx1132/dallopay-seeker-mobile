import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { Card, Chip, H1, H2, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { AppConfig } from '@/constants/app-config'
import { getProxyHealth } from '@/lib/coingecko'
import { GUARD_MIN_SCORE } from '@/lib/guard'
import { useNetwork } from '@/features/network/use-network'

function Line({ k, v }: { k: string; v: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: C.sub, fontSize: 13 }}>{k}</Text>
      <Text style={{ color: C.text, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' }}>{v}</Text>
    </Row>
  )
}

export default function SettingsScreen() {
  const router = useRouter()
  const { selectedNetwork } = useNetwork()
  const health = useQuery({ queryKey: ['proxy-health'], queryFn: getProxyHealth })
  const h = health.data
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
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
          <Sub>Prices, pools, token safety data and holder data come from the CoinGecko API (Analyst plan) through the DalloPay proxy. The API key exists only on the server.</Sub>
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
