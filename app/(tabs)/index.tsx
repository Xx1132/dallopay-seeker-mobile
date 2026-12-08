import { useCallback, useState } from 'react'
import * as Clipboard from 'expo-clipboard'
import { Image, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Button, Card, Chip, ErrorNote, H1, H2, Label, PoweredByCoinGecko, Row, Stat, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { usePrices } from '@/hooks/use-prices'
import { isSeekerDevice, useSeekerVerify } from '@/hooks/use-seeker'
import { getUsdcBalance } from '@/lib/pay'
import { loadHistory, PaymentRecord, spendPnlUsd } from '@/lib/history'
import { fmtCrypto, fmtFiat, fmtPct, short } from '@/lib/format'
import { getProxyHealth } from '@/lib/coingecko'
import { useNetwork } from '@/features/network/use-network'
import { AppConfig } from '@/constants/app-config'
import { readSgtMints } from '@/lib/sgt'
import { isVip, useVipPass } from '@/lib/vip'
import { FEE_POLICY } from '@/lib/settle'
import { describeWalletError, WalletHelp } from '@/components/wallet-help'

const ASSETS = [
  { id: 'solana', sym: 'SOL', name: 'Solana', color: C.purple },
  { id: 'usd-coin', sym: 'USDC', name: 'USD Coin', color: C.blue },
  { id: 'seeker', sym: 'SKR', name: 'Seeker', color: C.green },
] as const

export default function HomeScreen() {
  const router = useRouter()
  const qc = useQueryClient()
  const { account, connect, disconnect, connection } = useMobileWallet()
  const { selectedNetwork, getExplorerUrl } = useNetwork()
  const prices = usePrices()
  const seeker = useSeekerVerify()
  const [history, setHistory] = useState<PaymentRecord[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<unknown>(null)
  const onSeeker = isSeekerDevice()
  const vipPass = useVipPass(account?.address.toBase58())
  const vip = isVip(vipPass.data)
  const [lookup, setLookup] = useState('')
  const [faucetHelp, setFaucetHelp] = useState(false)
  const sgtLookup = useQuery({
    queryKey: ['sgt-lookup', lookup],
    enabled: false,
    queryFn: () => readSgtMints(lookup.trim()),
  })

  const balances = useQuery({
    queryKey: ['balances', selectedNetwork.id, account?.address.toBase58()],
    enabled: !!account,
    queryFn: async () => {
      const [lamports, usdc] = await Promise.all([connection.getBalance(account!.address), getUsdcBalance(connection, account!.address)])
      return { sol: lamports / LAMPORTS_PER_SOL, usdc }
    },
    refetchInterval: 20_000,
  })
  const health = useQuery({ queryKey: ['proxy-health'], queryFn: getProxyHealth, refetchInterval: 60_000 })

  useFocusEffect(
    useCallback(() => {
      loadHistory().then(setHistory)
      qc.invalidateQueries({ queryKey: ['balances'] })
    }, [qc]),
  )

  const p = prices.data
  const solKrw = p?.solana?.krw ?? 0
  const totalKrw = balances.data ? balances.data.sol * solKrw + balances.data.usdc * (p?.['usd-coin']?.krw ?? 0) : 0

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e)
    } finally {
      setBusy(null)
    }
  }

  const totalSpentUsd = history.reduce((s, h) => s + h.cryptoAmount * h.usdPriceAtPay, 0)
  const totalPnl = history.reduce((s, h) => s + spendPnlUsd(h, h.asset === 'SOL' ? (p?.solana?.usd ?? h.usdPriceAtPay) : (p?.['usd-coin']?.usd ?? 1)), 0)

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            tintColor={C.green}
            refreshing={prices.isFetching && !prices.isLoading}
            onRefresh={() => {
              prices.refetch()
              balances.refetch()
              loadHistory().then(setHistory)
            }}
          />
        }
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row style={{ gap: 10 }}>
            <Image source={require('@/assets/images/icon.png')} style={{ width: 36, height: 36, borderRadius: 10 }} />
            <View>
              <H1 style={{ fontSize: 22 }}>DalloPay</H1>
              <Text style={{ color: C.sub, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>SCAN · CHECK · TAP-TO-PAY</Text>
            </View>
          </Row>
          <Row style={{ gap: 6 }}>
            {onSeeker ? <Chip text="Seeker" icon="phone-portrait" color={C.green} /> : null}
            <Chip text={selectedNetwork.label} icon="git-network" color={C.purple} />
            <Pressable testID="open-settings" accessibilityLabel="Settings" onPress={() => router.push('/settings')} hitSlop={10}>
              <Ionicons name="settings-outline" size={22} color={C.sub} />
            </Pressable>
          </Row>
        </Row>

        {/* Wallet */}
        <LinearGradient colors={['#2A1B54', '#0F2A3A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: R.xl, padding: 18, gap: 12, borderWidth: 1, borderColor: '#3B2F6E' }}>
          {account ? (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <Label style={{ color: '#B9B2E0' }}>Wallet · Mobile Wallet Adapter</Label>
                <Pressable onPress={() => Linking.openURL(getExplorerUrl(`address/${account.address.toBase58()}`))}>
                  <Row style={{ gap: 4 }}>
                    <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 12 }}>{short(account.address.toBase58(), 5)}</Text>
                    <Ionicons name="open-outline" size={12} color={C.sub} />
                  </Row>
                </Pressable>
              </Row>
              <Text style={{ color: C.text, fontSize: 32, fontWeight: '900' }}>{balances.data ? fmtFiat(totalKrw, 'krw') : '—'}</Text>
              <Row style={{ gap: 12 }}>
                <Stat label="SOL" value={balances.data ? balances.data.sol.toFixed(4) : '…'} />
                <Stat label="USDC (devnet)" value={balances.data ? balances.data.usdc.toFixed(2) : '…'} />
              </Row>
              <Row style={{ gap: 8 }}>
                <Button
                  title="Airdrop 1 SOL"
                  icon="water"
                  variant="dark"
                  style={{ flex: 1 }}
                  loading={busy === 'airdrop'}
                  onPress={() =>
                    run('airdrop', async () => {
                      try {
                        const sig = await connection.requestAirdrop(account.address, LAMPORTS_PER_SOL)
                        await connection.confirmTransaction(sig, 'confirmed')
                        await balances.refetch()
                      } catch (e) {
                        // Devnet's RPC faucet is closed or rate-limited (2026-12-08: HTTP 410 "faucet is closed on
                        // this cluster"). Point to the web faucet instead of showing the raw JSON-RPC error.
                        setFaucetHelp(true)
                        throw Object.assign(new Error('The devnet RPC faucet did not send SOL (it is closed or rate-limited). Get free devnet SOL at faucet.solana.com: copy your address below, paste it there, then pull down to refresh.'), { name: 'AppError', cause: e })
                      }
                    })
                  }
                />
                <Button title="Disconnect" icon="log-out" variant="ghost" style={{ flex: 1 }} onPress={() => run('dc', disconnect)} />
              </Row>
            </>
          ) : (
            <>
              <Label style={{ color: '#B9B2E0' }}>Get started</Label>
              <H2 style={{ fontSize: 20 }}>Pay any merchant in KRW or USD with SOL or USDC — at the live CoinGecko rate.</H2>
              <Button title="Connect Wallet" icon="flash" loading={busy === 'connect'} onPress={() => run('connect', connect)} testID="connect" />
              <Sub style={{ color: '#B9B2E0', fontSize: 12 }}>Seeker Wallet, Phantom, Solflare or the MWA Fake Wallet — via Mobile Wallet Adapter.</Sub>
            </>
          )}
          {account && faucetHelp ? (
            <Row style={{ gap: 8 }}>
              <Button title="Copy address" icon="copy" variant="dark" style={{ flex: 1 }} onPress={() => Clipboard.setStringAsync(account.address.toBase58())} />
              <Button title="faucet.solana.com" icon="open-outline" variant="dark" style={{ flex: 1 }} onPress={() => Linking.openURL('https://faucet.solana.com/')} />
            </Row>
          ) : null}
          <Button testID="open-send" title="Send to name.skr / .sol" icon="at" variant="dark" onPress={() => router.push('/send')} />
        </LinearGradient>
        {err && describeWalletError(err).kind !== 'other' ? <WalletHelp error={err} onRetry={() => run('connect', connect)} /> : <ErrorNote error={err} />}

        {/* Seeker Genesis Token */}
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Seeker Genesis Token</H2>
            {vip ? (
              <Chip text="SGT VIP" icon="ribbon" color={C.green} />
            ) : seeker.data ? (
              seeker.data.isSeekerOwner ? (
                <Chip text="VERIFIED SEEKER" icon="ribbon" color={C.green} />
              ) : seeker.data.rpcUnavailable ? (
                <Chip text="SIGNATURE OK" icon="checkmark" color={C.blue} />
              ) : (
                <Chip text="NO SGT" color={C.amber} />
              )
            ) : (
              <Chip text="SIWS + server check" color={C.sub} />
            )}
          </Row>
          {seeker.data ? (
            <Sub>
              {seeker.data.isSeekerOwner
                ? `Signature verified server-side; SGT ${short(seeker.data.sgtMints[0], 6)} read ${seeker.data.source === 'device' ? 'on-device from mainnet (' + (seeker.data.rpc ?? 'rpc') + ')' : 'by the Worker'}.`
                : seeker.data.rpcUnavailable
                  ? 'SIWS signature verified by the server. Mainnet SGT lookup is temporarily unavailable — try again shortly.'
                  : 'Signature verified, but this wallet holds no Seeker Genesis Token on mainnet.'}
            </Sub>
          ) : (
            <Sub>Sign in with Solana; our Worker verifies the signature and checks the wallet for a Seeker Genesis Token (mainnet, Token-2022).</Sub>
          )}
          <Button
            title={seeker.data ? 'Verify again' : 'Verify Seeker ownership'}
            icon="finger-print"
            variant="dark"
            disabled={!account}
            loading={seeker.isPending}
            onPress={() => seeker.mutate()}
          />
          {seeker.error ? <ErrorNote error={seeker.error} /> : null}
          <View style={{ backgroundColor: vip ? C.green + '14' : C.bg2, borderRadius: R.md, padding: 12, gap: 4, borderWidth: 1, borderColor: vip ? C.green + '55' : C.border }}>
            <Text style={{ color: vip ? C.green : C.text, fontWeight: '800' }}>{vip ? 'VIP unlocked: 0% fee · priority settlement' : 'SGT holders pay 0% DalloPay fee'}</Text>
            <Sub style={{ fontSize: 12 }}>
              Standard {FEE_POLICY.standardBps / 100}% → SGT VIP 0%, plus a {FEE_POLICY.vipPriorityMicroLamports / 1000}k µlamports/CU priority fee so VIP payments land first. Pass bound to the verified address, 24 h.
            </Sub>
          </View>
          <Label>Look up any wallet (read-only, mainnet)</Label>
          <Row style={{ gap: 8 }}>
            <TextInput
              value={lookup}
              onChangeText={setLookup}
              placeholder="Solana address"
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ flex: 1, color: C.text, backgroundColor: C.bg2, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'monospace', fontSize: 12, borderWidth: 1, borderColor: C.border }}
            />
            <Button title="Check" icon="search" variant="dark" loading={sgtLookup.isFetching} disabled={lookup.trim().length < 32} onPress={() => sgtLookup.refetch()} />
          </Row>
          {sgtLookup.data ? (
            <Sub style={{ color: sgtLookup.data.mints.length ? C.green : C.amber }}>
              {sgtLookup.data.mints.length
                ? `${short(lookup.trim(), 5)} holds SGT ${short(sgtLookup.data.mints[0], 5)} — would be VIP after a signed check (${sgtLookup.data.rpc}).`
                : `${short(lookup.trim(), 5)} holds no Seeker Genesis Token (${sgtLookup.data.rpc}).`}
            </Sub>
          ) : sgtLookup.error ? (
            <ErrorNote error={sgtLookup.error} />
          ) : null}
        </Card>

        {/* Live rates */}
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Live rates</H2>
            <Chip text="auto · 30s" icon="pulse" color={C.green} />
          </Row>
          {prices.error ? <ErrorNote error={prices.error} /> : null}
          {ASSETS.map((a) => {
            const d = p?.[a.id]
            const ch = d?.krw_24h_change ?? d?.usd_24h_change
            return (
              <Row key={a.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border, gap: 12 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: a.color + '33', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: a.color, fontWeight: '900', fontSize: 11 }}>{a.sym}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: '800' }}>{a.name}</Text>
                  <Text style={{ color: C.dim, fontSize: 12 }}>{d ? fmtFiat(d.usd, 'usd') : '…'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{d ? fmtFiat(d.krw, 'krw') : '…'}</Text>
                  <Text style={{ color: (ch ?? 0) >= 0 ? C.green : C.red, fontSize: 12, fontWeight: '700' }}>{fmtPct(ch)}</Text>
                </View>
              </Row>
            )
          })}
          <PoweredByCoinGecko compact />
        </Card>

        {/* Payments & spend PnL */}
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Payments</H2>
            {history.length ? (
              <Chip text={`Spend PnL ${totalPnl >= 0 ? '+' : ''}${fmtFiat(totalPnl, 'usd')}`} color={totalPnl >= 0 ? C.amber : C.green} />
            ) : null}
          </Row>
          {history.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 14, gap: 8 }}>
              <Ionicons name="receipt-outline" size={28} color={C.dim} />
              <Sub>No payments yet. Scan a merchant QR or try the demo request.</Sub>
              <Button title="Scan & Pay" icon="scan" variant="dark" onPress={() => router.push('/scan')} />
            </View>
          ) : (
            <>
              <Sub style={{ fontSize: 12 }}>
                Total spent {fmtFiat(totalSpentUsd, 'usd')}. Spend PnL = what the crypto you paid with is worth now vs. at checkout.
              </Sub>
              {history.slice(0, 6).map((h) => {
                const now = h.asset === 'SOL' ? p?.solana?.usd : p?.['usd-coin']?.usd
                const pnl = now ? spendPnlUsd(h, now) : 0
                return (
                  <Pressable key={h.signature} onPress={() => Linking.openURL(getExplorerUrl(`tx/${h.signature}`))}>
                    <Row style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border, gap: 10 }}>
                      <Ionicons name="checkmark-circle" size={22} color={C.green} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: C.text, fontWeight: '700' }}>{h.label || short(h.merchant)}</Text>
                        <Text style={{ color: C.dim, fontSize: 11 }}>
                          {new Date(h.ts).toLocaleString()} · {fmtCrypto(h.cryptoAmount, h.asset)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: C.text, fontWeight: '800' }}>{fmtFiat(h.fiatAmount, h.currency)}</Text>
                        <Text style={{ color: pnl >= 0 ? C.amber : C.green, fontSize: 11 }}>
                          {pnl >= 0 ? '+' : ''}
                          {fmtFiat(pnl, 'usd')}
                        </Text>
                      </View>
                    </Row>
                  </Pressable>
                )
              })}
              <PoweredByCoinGecko compact />
            </>
          )}
        </Card>

        <Row style={{ justifyContent: 'center', gap: 6 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: health.data?.coingecko?.ok ? C.green : C.amber }} />
          <Text style={{ color: C.dim, fontSize: 11 }}>
            CoinGecko proxy {health.data ? (health.data.coingecko.ok ? 'online' : 'reachable · key not set') : 'checking…'} · API key never leaves the server
          </Text>
        </Row>
        {/* Footer: required attribution */}
        <Pressable onPress={() => Linking.openURL(AppConfig.coingeckoUrl)} style={{ alignItems: 'center', gap: 2, paddingVertical: 8 }}>
          <Text style={{ color: C.cg, fontWeight: '800', fontSize: 13 }}>Powered by CoinGecko API</Text>
          <Text style={{ color: C.dim, fontSize: 11 }}>{AppConfig.coingeckoUrl}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  )
}
