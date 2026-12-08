/**
 * Deep link: dallopay://guard?mint=<SPL mint>&amount_usd=<usd>
 * Lets another app or agent (e.g. dallopay-coingecko-agent) open the Rug-Pull Circuit Breaker verdict
 * for a token and payment size on the phone.
 */
import { Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { CircuitBreakerPanel } from '@/components/circuit-breaker'
import { Button, Card, H1, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C } from '@/constants/theme'
import { guardPayment } from '@/lib/guard'
import { isPublicKey } from '@/lib/payment-request'
import { short } from '@/lib/format'

export default function GuardScreen() {
  const router = useRouter()
  const { mint, amount_usd } = useLocalSearchParams<{ mint?: string; amount_usd?: string }>()
  const valid = !!mint && isPublicKey(mint)
  const usd = Number(amount_usd ?? 10) > 0 ? Number(amount_usd ?? 10) : 10
  const guard = useQuery({ queryKey: ['guard', mint, Math.round(usd * 100)], enabled: valid, queryFn: () => guardPayment(mint!, usd), retry: 0 })
  const d = guard.data
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={28} color={C.text} />
          </Pressable>
          <H1 style={{ fontSize: 22 }}>Circuit Breaker</H1>
          <View style={{ width: 28 }} />
        </Row>
        {!valid ? (
          <Sub>Invalid token address in the link.</Sub>
        ) : (
          <Card>
            <Sub>
              Paying ${usd} with {d?.token?.symbol ?? short(mint!)}
            </Sub>
            <CircuitBreakerPanel decision={d} loading={guard.isLoading} symbol={d?.token?.symbol ?? short(mint!)} />
            {d && d.verdict === 'BLOCK' && d.safeRoute ? <Sub>{d.safeRoute.message}</Sub> : null}
            <Button title="Full token report" icon="shield-checkmark" variant="dark" onPress={() => router.push({ pathname: '/check', params: { mint: mint! } })} />
          </Card>
        )}
        <PoweredByCoinGecko />
      </ScrollView>
    </SafeAreaView>
  )
}
