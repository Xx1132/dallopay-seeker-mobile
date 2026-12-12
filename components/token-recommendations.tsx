/**
 * Pay-With-Anything v1.4: "what should I pay this bill with?"
 *
 * Reads the connected wallet (payment network + the same address on mainnet), asks the Rug-Pull Circuit
 * Breaker about every token for THIS bill in one batch, and shows one list sorted safest and cheapest
 * first (lib/token-ranking.ts). The top token the wallet can cover is marked Recommended. A BLOCK row keeps
 * the one-tap USDC safe route. Nothing here signs: a tap only chooses what the Pay button will use.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { Connection, PublicKey } from '@solana/web3.js'
import { Button, Chip, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { MAINNET_USDC_MINT, WSOL_MINT } from '@/constants/app-config'
import { guardBatch } from '@/lib/guard'
import { guardMintOf, quickPicks, readClusterHoldings, readMainnetHoldings } from '@/lib/holdings'
import { Grade, mergeHoldings, rankTokens, RankedToken } from '@/lib/token-ranking'
import { fmtCompact } from '@/lib/safety'
import { fmtFiat } from '@/lib/format'
import type { PayAsset } from '@/lib/payment-request'

export type PickTarget = { kind: 'asset'; asset: PayAsset } | { kind: 'token'; mint: string; symbol: string }

const GRADE: Record<Grade, { color: string; icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  SAFE: { color: C.green, icon: 'shield-checkmark', label: 'SAFE' },
  CAUTION: { color: C.amber, icon: 'alert-circle', label: 'CAUTION' },
  BLOCK: { color: C.red, icon: 'close-circle', label: 'BLOCK' },
}

/** What a row pays with: SOL / USDC (held anywhere) are direct transfers, the rest is a guarded token. */
export function targetOf(r: RankedToken): PickTarget {
  const g = guardMintOf(r)
  if (g === MAINNET_USDC_MINT) return { kind: 'asset', asset: 'USDC' }
  if (g === WSOL_MINT) return { kind: 'asset', asset: 'SOL' }
  return { kind: 'token', mint: r.mint, symbol: r.symbol }
}

const sameTarget = (a: PickTarget, b: PickTarget | null) =>
  !!b &&
  a.kind === b.kind &&
  (a.kind === 'asset' ? a.asset === (b as { asset: PayAsset }).asset : a.mint === (b as { mint: string }).mint)

export function TokenRecommendations({
  owner,
  connection,
  network,
  networkLabel,
  billUsd,
  newLaunch,
  selected,
  autoPick,
  onPick,
  onPayUsdc,
  onConnect,
}: {
  owner?: PublicKey
  connection: Connection
  network: string
  networkLabel: string
  billUsd: number
  newLaunch?: { mint: string; symbol: string } | null
  selected: PickTarget | null
  /** true until the customer chooses: then a recommended SOL / USDC is selected for them, once */
  autoPick: boolean
  onPick: (t: PickTarget, how: 'tap' | 'auto') => void
  onPayUsdc: () => void
  onConnect: () => void
}) {
  const addr = owner?.toBase58()
  const cluster = useQuery({
    queryKey: ['holdings-cluster', addr, network],
    enabled: !!owner,
    queryFn: () => readClusterHoldings(connection, owner!),
    staleTime: 30_000,
  })
  const mainnet = useQuery({
    queryKey: ['holdings-mainnet', addr],
    enabled: !!addr,
    queryFn: () => readMainnetHoldings(addr!),
    staleTime: 60_000,
    retry: 0,
  })
  const holdings = useMemo(
    () =>
      mergeHoldings(
        [
          cluster.data ??
            (owner
              ? []
              : [
                  {
                    mint: WSOL_MINT,
                    symbol: 'SOL',
                    amount: 0,
                    decimals: 9,
                    source: 'none' as const,
                    settle: 'SOL' as const,
                  },
                  {
                    mint: MAINNET_USDC_MINT,
                    symbol: 'USDC',
                    amount: 0,
                    decimals: 6,
                    source: 'none' as const,
                    settle: 'USDC' as const,
                  },
                ]),
          mainnet.data ?? [],
          quickPicks(newLaunch),
        ],
        12,
        guardMintOf,
      ),
    [cluster.data, mainnet.data, newLaunch, owner],
  )
  const mints = useMemo(() => [...new Set(holdings.map(guardMintOf))], [holdings])
  const cents = Math.round(billUsd * 100)
  const guard = useQuery({
    queryKey: ['guard-batch', mints.join(','), cents],
    enabled: cents > 0 && mints.length > 0,
    queryFn: () => guardBatch(mints, cents / 100),
    staleTime: 20_000,
    retry: 0,
  })
  const ranked = useMemo(
    () => (guard.data ? rankTokens(holdings, guard.data, cents / 100, guardMintOf) : []),
    [guard.data, holdings, cents],
  )
  const best = ranked.find((r) => r.recommended)

  // Select a recommended direct transfer (USDC / SOL) for the customer once, before they choose anything.
  const autoDone = useRef(false)
  useEffect(() => {
    if (!autoPick || autoDone.current || !best || !best.settle || cluster.isLoading) return
    autoDone.current = true
    const t = targetOf(best)
    if (!sameTarget(t, selected)) onPick(t, 'auto')
  }, [autoPick, best, cluster.isLoading, onPick, selected])

  const loading = (!!owner && cluster.isLoading) || guard.isLoading
  const counts = ranked.reduce((m, r) => ((m[r.grade] = (m[r.grade] ?? 0) + 1), m), {} as Record<Grade, number>)
  // the top rows, plus the selected one if it ranks lower; the rest behind "Show all"
  const [all, setAll] = useState(false)
  const shown = all ? ranked : ranked.filter((r, i) => i < SHORT_LIST || sameTarget(targetOf(r), selected))
  const heldOk = ranked.filter((r) => r.source !== 'none' && r.grade !== 'BLOCK')
  const emptyNote =
    !heldOk.length && ranked.some((r) => r.source !== 'none' && r.amount > 0)
      ? `Everything this wallet holds is blocked for ${fmtFiat(cents / 100, 'usd')}. Pay in USDC instead.`
      : `This wallet does not hold enough to cover ${fmtFiat(cents / 100, 'usd')} yet. Top up on Home, then pay in USDC or SOL.`

  return (
    <View testID="token-recommendations" style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Label>Your tokens · ranked for this bill</Label>
        {guard.data ? (
          <Text style={{ color: C.dim, fontSize: 11 }}>
            {counts.SAFE ?? 0} safe · {counts.CAUTION ?? 0} caution · {counts.BLOCK ?? 0} blocked
          </Text>
        ) : null}
      </View>
      {!owner ? (
        <Row style={{ gap: 10, backgroundColor: C.bg2, borderRadius: R.md, padding: 12 }}>
          <Ionicons name="wallet-outline" size={18} color={C.purple} />
          <Text style={{ color: C.sub, fontSize: 12, flex: 1 }}>
            Connect your wallet to scan what it holds. Until then these are the tokens DalloPay accepts.
          </Text>
          <Button title="Connect" variant="dark" onPress={onConnect} style={{ height: 40, paddingHorizontal: 14 }} />
        </Row>
      ) : null}
      {loading ? (
        <Row style={{ gap: 10, backgroundColor: C.bg2, borderRadius: R.md, padding: 14 }}>
          <ActivityIndicator color={C.teal} />
          <Text style={{ color: C.sub, flex: 1, fontSize: 12 }}>
            {owner && cluster.isLoading
              ? 'Reading your wallet…'
              : `Checking ${mints.length} tokens with the Rug-Pull Circuit Breaker…`}
          </Text>
        </Row>
      ) : null}
      {best ? (
        <Sub style={{ fontSize: 12 }}>
          <Text style={{ color: C.green, fontWeight: '800' }}>Recommended: {best.symbol}</Text>
          {best.settle
            ? ' — settles directly with no swap, the lowest cost.'
            : ` — the safest token you hold for this bill (swap cost ~${pct(best.costPct)}).`}
        </Sub>
      ) : guard.data && owner ? (
        <Sub style={{ fontSize: 12, color: C.amber }}>{emptyNote}</Sub>
      ) : null}
      {shown.map((r) => (
        <TokenRow
          key={`${r.mint}:${r.source}`}
          r={r}
          on={sameTarget(targetOf(r), selected)}
          onPress={() => onPick(targetOf(r), 'tap')}
          onPayUsdc={onPayUsdc}
          billUsd={cents / 100}
          networkLabel={networkLabel}
        />
      ))}
      {ranked.length > shown.length || all ? (
        <Pressable
          testID="rank-show-all"
          onPress={() => setAll(!all)}
          accessibilityRole="button"
          hitSlop={8}
          style={{ alignSelf: 'center', paddingVertical: 6 }}
        >
          <Text style={{ color: C.teal, fontWeight: '800', fontSize: 13 }}>
            {all ? 'Show fewer' : `Show all ${ranked.length} tokens`}
          </Text>
        </Pressable>
      ) : null}
      {mainnet.isError ? (
        <Sub style={{ fontSize: 11 }}>
          Mainnet balances could not be read right now; showing {networkLabel} balances.
        </Sub>
      ) : null}
      {ranked.length ? <PoweredByCoinGecko compact /> : null}
    </View>
  )
}

function TokenRow({
  r,
  on,
  onPress,
  onPayUsdc,
  billUsd,
  networkLabel,
}: {
  r: RankedToken
  on: boolean
  onPress: () => void
  onPayUsdc: () => void
  billUsd: number
  networkLabel: string
}) {
  const g = GRADE[r.grade]
  const where =
    r.source === 'cluster' ? `${networkLabel} wallet` : r.source === 'mainnet' ? 'Mainnet wallet' : 'Not in wallet'
  const reason = r.grade === 'BLOCK' ? (r.decision?.blocks?.[0]?.detail ?? 'No safety answer: fail-closed.') : null
  return (
    <Pressable
      testID={`rank-${r.symbol}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${r.symbol}, ${g.label}${r.recommended ? ', recommended' : ''}, ${where}`}
      style={{
        borderRadius: R.md,
        borderWidth: on || r.recommended ? 2 : 1,
        borderColor: on ? C.green : r.recommended ? C.green + '88' : C.border,
        backgroundColor: on ? C.green + '12' : C.bg2,
        padding: 12,
        gap: 6,
      }}
    >
      <Row style={{ gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            <Text style={{ color: C.text, fontWeight: '900', fontSize: 15 }}>{r.symbol}</Text>
            {r.recommended ? <Chip text="Recommended" icon="star" color={C.green} /> : null}
          </Row>
          <Text style={{ color: C.dim, fontSize: 11, marginTop: 2 }}>
            {where}
            {r.source !== 'none' ? ` · ${fmtCompact(r.amount)}` : ''}
            {r.heldUsd !== null && r.source !== 'none' ? ` (${fmtFiat(r.heldUsd, 'usd')})` : ''}
          </Text>
        </View>
        <Chip text={r.score !== null ? `${g.label} ${r.score}` : g.label} icon={g.icon} color={g.color} />
      </Row>
      {r.grade !== 'BLOCK' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: '700' }}>
            {r.needed !== null ? `≈ ${fmtCompact(r.needed)} ${r.symbol}` : '…'}
          </Text>
          <Text style={{ color: r.covers ? C.sub : C.amber, fontSize: 11 }}>
            {r.settle ? 'direct · no swap' : `swap ~${pct(r.costPct)}`}
            {r.source !== 'none' && !r.covers ? ' · not enough' : ''}
          </Text>
        </Row>
      ) : (
        <Row style={{ gap: 8, alignItems: 'center' }}>
          <Text style={{ color: C.sub, fontSize: 11, flex: 1 }} numberOfLines={2}>
            {reason}
          </Text>
          <Button
            testID={`rank-${r.symbol}-usdc`}
            title={`Pay ${fmtFiat(billUsd, 'usd')} in USDC`}
            icon="shield-checkmark"
            onPress={onPayUsdc}
            style={{ height: 40, paddingHorizontal: 12 }}
          />
        </Row>
      )}
    </Pressable>
  )
}

const SHORT_LIST = 4

const pct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(x < 0.01 ? 3 : 2)}%`)
