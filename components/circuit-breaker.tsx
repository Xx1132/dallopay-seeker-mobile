import { ActivityIndicator, Modal, ScrollView, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { Button, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import type { GuardDecision, GuardReason } from '@/lib/guard'
import { fmtCompact } from '@/lib/safety'

function ScorePill({ score, allow }: { score: number; allow: boolean }) {
  const color = allow ? C.green : C.red
  return (
    <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 4, borderColor: color, alignItems: 'center', justifyContent: 'center', backgroundColor: color + '14' }}>
      <Text style={{ color, fontSize: 22, fontWeight: '900' }}>{score}</Text>
      <Text style={{ color: C.dim, fontSize: 9, marginTop: -2 }}>/100</Text>
    </View>
  )
}

function ReasonRow({ r }: { r: GuardReason }) {
  const color = r.level === 'good' ? C.green : r.level === 'warn' ? C.amber : C.red
  return (
    <Row style={{ gap: 8, alignItems: 'flex-start' }}>
      <Ionicons name={r.level === 'warn' ? 'alert-circle' : r.level === 'good' ? 'checkmark-circle' : 'close-circle'} size={16} color={color} style={{ marginTop: 1 }} />
      <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>
        {r.detail}
        {r.points ? <Text style={{ color: C.dim }}>{`  ${r.points}`}</Text> : null}
      </Text>
    </Row>
  )
}

/** Inline status on the Pay screen while a long-tail token is selected. */
export function CircuitBreakerPanel({ decision, loading, symbol }: { decision?: GuardDecision; loading: boolean; symbol: string }) {
  if (loading || !decision) {
    return (
      <Row style={{ gap: 10, backgroundColor: C.bg2, borderRadius: R.md, padding: 14 }}>
        <ActivityIndicator color={C.teal} />
        <Text style={{ color: C.sub, flex: 1 }}>Rug-Pull Circuit Breaker: checking {symbol} liquidity, volatility and safety on CoinGecko…</Text>
      </Row>
    )
  }
  const allow = decision.verdict === 'ALLOW'
  const m = decision.metrics
  return (
    <View testID="circuit-breaker" style={{ backgroundColor: allow ? '#0E2A22' : '#2A1020', borderRadius: R.md, padding: 14, gap: 10, borderWidth: 1, borderColor: (allow ? C.green : C.red) + '66' }}>
      <Row style={{ gap: 12 }}>
        <ScorePill score={decision.score} allow={allow} />
        <View style={{ flex: 1 }}>
          <Label>Rug-Pull Circuit Breaker</Label>
          <Text style={{ color: allow ? C.green : C.red, fontSize: 18, fontWeight: '900' }}>{allow ? 'SAFE TO PAY' : 'PAYMENT BLOCKED'}</Text>
          <Text style={{ color: C.sub, fontSize: 11 }}>
            pass ≥ {decision.threshold} · fail-closed · {decision.latencyMs} ms
          </Text>
        </View>
      </Row>
      <Row style={{ gap: 14, flexWrap: 'wrap' }}>
        <Mini label="Liquidity" value={m.liquidityUsd !== undefined ? `$${fmtCompact(m.liquidityUsd)}` : '—'} />
        <Mini label="24h" value={m.change24h !== undefined && m.change24h !== null ? `${m.change24h > 0 ? '+' : ''}${m.change24h.toFixed(1)}%` : '—'} />
        <Mini label="Slippage" value={m.priceImpact !== undefined ? `${(m.priceImpact * 100).toFixed(m.priceImpact < 0.01 ? 3 : 2)}%` : '—'} />
        <Mini label="Top 10" value={m.top10Pct !== undefined && m.top10Pct !== null ? `${m.top10Pct.toFixed(0)}%` : '—'} />
      </Row>
      {decision.reasons.slice(0, allow ? 2 : 3).map((r) => (
        <ReasonRow key={r.code + r.detail} r={r} />
      ))}
    </View>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={{ color: C.dim, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' }}>{label}</Text>
      <Text style={{ color: C.text, fontSize: 13, fontWeight: '800' }}>{value}</Text>
    </View>
  )
}

/** Fail-closed block modal with the one-tap safe route. */
export function CircuitBreakerModal({
  visible,
  decision,
  symbol,
  amountLabel,
  onPayUsdc,
  onPaySol,
  onClose,
}: {
  visible: boolean
  decision?: GuardDecision
  symbol: string
  amountLabel: string
  onPayUsdc: () => void
  onPaySol: () => void
  onClose: () => void
}) {
  if (!decision) return null
  const items = [...decision.blocks.filter((b) => b.code !== 'SCORE_BELOW_THRESHOLD'), ...decision.reasons.filter((r) => r.level !== 'good')]
  const seen = new Set<string>()
  const list = items.filter((r) => (seen.has(r.code) ? false : (seen.add(r.code), true))).slice(0, 5)
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end' }}>
        <View testID="circuit-breaker-modal" style={{ backgroundColor: C.card, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, padding: 20, gap: 14, borderWidth: 1, borderColor: C.red + '66', maxHeight: '88%' }}>
          <ScrollView contentContainerStyle={{ gap: 14 }}>
            <Row style={{ gap: 12 }}>
              <LinearGradient colors={[C.red, '#B8325A']} style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="flash-off" size={28} color="#fff" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.red, fontWeight: '900', fontSize: 12, letterSpacing: 1 }}>CIRCUIT BREAKER TRIPPED</Text>
                <Text style={{ color: C.text, fontWeight: '900', fontSize: 20 }}>Paying with {symbol} is blocked</Text>
              </View>
            </Row>
            <Row style={{ gap: 12 }}>
              <ScorePill score={decision.score} allow={false} />
              <Sub style={{ flex: 1 }}>
                Safety score {decision.score}/100 is under the {decision.threshold} line. DalloPay fails closed, so this payment was stopped before your wallet opened. No funds moved.
              </Sub>
            </Row>
            <View style={{ backgroundColor: C.bg2, borderRadius: R.md, padding: 12, gap: 8 }}>
              {list.map((r) => (
                <ReasonRow key={r.code} r={r} />
              ))}
            </View>
            <View style={{ backgroundColor: '#0E2233', borderRadius: R.md, padding: 12, gap: 4, borderWidth: 1, borderColor: C.blue + '55' }}>
              <Row style={{ gap: 6 }}>
                <Ionicons name="shield-checkmark" size={16} color={C.blue} />
                <Text style={{ color: C.text, fontWeight: '800' }}>Safe route</Text>
              </Row>
              <Sub>Pay the same {amountLabel} in USDC: a dollar-pegged stablecoin with deep liquidity, so the merchant gets exactly what they asked for.</Sub>
            </View>
            <Button testID="pay-usdc-instead" title={`Pay ${amountLabel} with USDC`} icon="shield-checkmark" onPress={onPayUsdc} />
            <Button title="Pay with SOL instead" icon="swap-horizontal" variant="dark" onPress={onPaySol} />
            <Button title="Cancel" variant="ghost" onPress={onClose} />
            <PoweredByCoinGecko compact />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
