import { useMemo, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { useQuery } from '@tanstack/react-query'
import Svg, { Circle } from 'react-native-svg'
import { Button, Card, Chip, ErrorNote, H1, H2, Label, PoweredByCoinGecko, Row, SafetyBadge, Stat, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { SAMPLE_TOKENS, SKR_MINT } from '@/constants/app-config'
import { getTokenInfo, getTokenMarket, getTopHolders, getTopPools } from '@/lib/coingecko'
import { buildSafetyReport, fmtCompact, priceImpact } from '@/lib/safety'
import { isPublicKey } from '@/lib/payment-request'
import { fmtFiat, fmtPct, fmtUsdSmall, short } from '@/lib/format'
import { usePrices } from '@/hooks/use-prices'

const SAMPLES = [{ label: 'SKR', mint: SKR_MINT }, ...SAMPLE_TOKENS]

export default function CheckScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ mint?: string }>()
  const [input, setInput] = useState(params.mint ?? '')
  const [mint, setMint] = useState<string | null>(params.mint && isPublicKey(params.mint) ? params.mint : null)
  const [tradeKrw, setTradeKrw] = useState('1000000')
  const prices = usePrices()

  // Sync when another screen (Scan) navigates here with a new mint
  const [seenParam, setSeenParam] = useState(params.mint)
  if (params.mint !== seenParam) {
    setSeenParam(params.mint)
    if (params.mint && isPublicKey(params.mint)) {
      setInput(params.mint)
      setMint(params.mint)
    }
  }

  const info = useQuery({ queryKey: ['info', mint], enabled: !!mint, queryFn: () => getTokenInfo(mint!) })
  const market = useQuery({ queryKey: ['market', mint], enabled: !!mint, queryFn: () => getTokenMarket(mint!) })
  const pools = useQuery({ queryKey: ['pools', mint], enabled: !!mint, queryFn: () => getTopPools(mint!) })
  const holders = useQuery({ queryKey: ['holders', mint], enabled: !!mint, queryFn: () => getTopHolders(mint!) })

  const report = useMemo(
    () => (info.data && pools.data ? buildSafetyReport(info.data, pools.data, holders.data ?? null) : null),
    [info.data, pools.data, holders.data],
  )
  const loading = !!mint && (info.isLoading || pools.isLoading)
  const error = info.error || pools.error || market.error

  const usdKrw = prices.data?.['usd-coin']?.krw ? prices.data['usd-coin'].krw / (prices.data['usd-coin'].usd || 1) : 1400
  const tradeUsd = Number(tradeKrw || 0) / usdKrw
  const top = pools.data?.[0]
  const impact = top ? priceImpact(tradeUsd, top.reserveUsd) : null
  const priceUsd = Number(market.data?.price_usd ?? 0)
  const gradeColor = report ? (report.grade === 'SAFE' ? C.green : report.grade === 'CAUTION' ? C.amber : C.red) : C.dim

  function go(v: string) {
    const t = v.trim()
    if (!isPublicKey(t)) return
    setInput(t)
    setMint(t)
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Row style={{ justifyContent: 'space-between' }}>
          <H1>Token Check</H1>
          <Chip text="Scan before you buy" icon="shield-checkmark" color={C.green} />
        </Row>

        <Card style={{ padding: 10 }}>
          <Row style={{ gap: 8 }}>
            <TextInput
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => go(input)}
              placeholder="SPL token mint address"
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ flex: 1, height: 44, color: C.text, backgroundColor: C.bg2, borderRadius: R.sm, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border, fontFamily: 'monospace', fontSize: 12 }}
            />
            <Button title="" icon="clipboard" variant="dark" style={{ width: 46, height: 44, paddingHorizontal: 0 }} onPress={async () => go(await Clipboard.getStringAsync())} />
            <Button title="" icon="scan" variant="dark" style={{ width: 46, height: 44, paddingHorizontal: 0 }} onPress={() => router.push('/scan')} />
          </Row>
          <Button title="Check token" icon="search" onPress={() => go(input)} disabled={!isPublicKey(input.trim())} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {SAMPLES.map((t) => (
              <Pressable key={t.mint} onPress={() => go(t.mint)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: mint === t.mint ? C.green + '22' : C.bg2, borderWidth: 1, borderColor: mint === t.mint ? C.green : C.border }}>
                <Text style={{ color: C.text, fontWeight: '800', fontSize: 12 }}>{t.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Card>

        {!mint ? (
          <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Ionicons name="shield-half" size={44} color={C.purple} />
            <H2>Know what you are paying with</H2>
            <Sub style={{ textAlign: 'center' }}>
              Mint & freeze authority, holder concentration, pool liquidity, slippage and live sell pressure — all from CoinGecko onchain data, in one score.
            </Sub>
          </Card>
        ) : null}

        {error ? <ErrorNote error={error} /> : null}
        {loading ? (
          <Card style={{ alignItems: 'center', paddingVertical: 30 }}>
            <Ionicons name="hourglass" size={28} color={C.sub} />
            <Sub>Scanning token on Solana…</Sub>
          </Card>
        ) : null}

        {report && info.data ? (
          <>
            <Card>
              <Row style={{ gap: 12 }}>
                {info.data.image_url ? (
                  <Image source={{ uri: info.data.image_url }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.bg2 }} />
                ) : (
                  <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.bg2 }} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: '900', fontSize: 18 }}>
                    {info.data.name} <Text style={{ color: C.sub, fontSize: 14 }}>{info.data.symbol}</Text>
                  </Text>
                  <Text style={{ color: C.dim, fontFamily: 'monospace', fontSize: 11 }}>{short(info.data.address, 8)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>{priceUsd ? fmtUsdSmall(priceUsd) : '—'}</Text>
                  <Text style={{ color: (top?.priceChange24h ?? 0) >= 0 ? C.green : C.red, fontSize: 12, fontWeight: '700' }}>{fmtPct(top?.priceChange24h)}</Text>
                </View>
              </Row>
              <Row style={{ gap: 16, marginTop: 6 }}>
                <ScoreRing score={report.score} color={gradeColor} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Label>DalloPay safety grade</Label>
                  <Text style={{ color: gradeColor, fontSize: 26, fontWeight: '900' }}>{report.grade}</Text>
                  <Row style={{ gap: 12 }}>
                    <Stat label="Holders" value={info.data.holders?.count ? fmtCompact(info.data.holders.count).replace('.00', '') : '—'} />
                    <Stat label="Mcap/FDV" value={market.data ? `$${fmtCompact(Number(market.data.market_cap_usd ?? market.data.fdv_usd ?? 0))}` : '…'} />
                  </Row>
                </View>
              </Row>
            </Card>

            <Card>
              <H2>Safety badges</H2>
              {report.badges.map((b) => (
                <SafetyBadge key={b.key} level={b.level} title={b.title} detail={b.detail} />
              ))}
            </Card>

            <Card>
              <H2>Slippage simulator</H2>
              <Sub>How much would the price move if you bought this amount through the deepest pool?</Sub>
              <Row style={{ gap: 8 }}>
                <Text style={{ color: C.sub, fontWeight: '800' }}>₩</Text>
                <TextInput
                  value={tradeKrw}
                  onChangeText={(t) => setTradeKrw(t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  style={{ flex: 1, height: 44, color: C.text, backgroundColor: C.bg2, borderRadius: R.sm, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border, fontSize: 16, fontWeight: '800' }}
                />
              </Row>
              {impact !== null && top ? (
                <View style={{ gap: 8 }}>
                  <Row style={{ gap: 12 }}>
                    <Stat label="Trade size" value={fmtFiat(tradeUsd, 'usd')} />
                    <Stat label="Price impact" value={`${(impact * 100).toFixed(impact < 0.001 ? 4 : 2)}%`} color={impact > 0.05 ? C.red : impact > 0.01 ? C.amber : C.green} />
                    <Stat label="You get ≈" value={priceUsd ? `${fmtCompact((tradeUsd * (1 - impact)) / priceUsd)}` : '—'} sub={info.data.symbol} />
                  </Row>
                  <Bar pct={Math.min(1, impact * 10)} color={impact > 0.05 ? C.red : impact > 0.01 ? C.amber : C.green} />
                  <Sub style={{ fontSize: 11 }}>Via {top.name} ({top.dex}) · reserve {fmtFiat(top.reserveUsd, 'usd')}</Sub>
                </View>
              ) : null}
            </Card>

            <Card>
              <H2>Top Solana pools</H2>
              {(pools.data ?? []).slice(0, 4).map((p) => {
                const b = p.tx24h?.buys ?? 0
                const sl = p.tx24h?.sells ?? 0
                const sr = b + sl ? sl / (b + sl) : 0
                return (
                  <View key={p.address} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border, gap: 6 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={{ color: C.text, fontWeight: '800', flex: 1 }} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={{ color: C.sub, fontSize: 12 }}>{p.dex}</Text>
                    </Row>
                    <Row style={{ gap: 10 }}>
                      <Stat label="Liquidity" value={`$${fmtCompact(p.reserveUsd)}`} />
                      <Stat label="Vol 24h" value={`$${fmtCompact(p.volume24hUsd)}`} />
                      <Stat label="Sells 24h" value={`${Math.round(sr * 100)}%`} color={sr > 0.6 ? C.red : sr > 0.52 ? C.amber : C.green} />
                    </Row>
                    <Bar pct={1 - sr} color={C.green} bg={C.red + '88'} />
                  </View>
                )
              })}
            </Card>

            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <H2>Holder concentration</H2>
                {report.top10Pct !== null ? <Chip text={`Top10 ${report.top10Pct.toFixed(1)}%`} color={report.top10Pct > 60 ? C.red : report.top10Pct > 35 ? C.amber : C.green} /> : null}
              </Row>
              {holders.data && holders.data.length ? (
                holders.data.slice(0, 6).map((h, i) => (
                  <View key={h.address + i} style={{ gap: 4 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={{ color: C.sub, fontSize: 12, fontFamily: 'monospace' }}>
                        #{h.rank ?? i + 1} {h.label || short(h.address, 5)}
                      </Text>
                      <Text style={{ color: C.text, fontWeight: '800', fontSize: 12 }}>{h.percentage.toFixed(2)}%</Text>
                    </Row>
                    <Bar pct={Math.min(1, h.percentage / 30)} color={C.purple} />
                  </View>
                ))
              ) : info.data.holders?.distribution_percentage ? (
                Object.entries(info.data.holders.distribution_percentage).map(([k, v]) => (
                  <View key={k} style={{ gap: 4 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={{ color: C.sub, fontSize: 12 }}>{k.replace('_', '–').replace('top–', 'Top ')}</Text>
                      <Text style={{ color: C.text, fontWeight: '800', fontSize: 12 }}>{Number(v).toFixed(1)}%</Text>
                    </Row>
                    <Bar pct={Number(v) / 100} color={C.purple} />
                  </View>
                ))
              ) : (
                <Sub>No holder data.</Sub>
              )}
            </Card>

            <Button
              title="View on GeckoTerminal"
              icon="open-outline"
              variant="dark"
              onPress={() => Linking.openURL(`https://www.geckoterminal.com/solana/tokens/${mint}`)}
            />
          </>
        ) : null}
        <PoweredByCoinGecko />
      </ScrollView>
    </SafeAreaView>
  )
}

function Bar({ pct, color, bg = C.bg2 }: { pct: number; color: string; bg?: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: bg, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(100, pct * 100))}%`, height: 6, backgroundColor: color, borderRadius: 3 }} />
    </View>
  )
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const size = 96
  const sw = 10
  const r = (size - sw) / 2
  const circ = 2 * Math.PI * r
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={C.bg2} strokeWidth={sw} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={sw} fill="none" strokeDasharray={`${circ}`} strokeDashoffset={circ * (1 - score / 100)} strokeLinecap="round" />
      </Svg>
      <Text style={{ color: C.text, fontSize: 28, fontWeight: '900' }}>{score}</Text>
      <Text style={{ color: C.dim, fontSize: 10, fontWeight: '700' }}>/ 100</Text>
    </View>
  )
}
