import { useEffect, useMemo, useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import * as Haptics from 'expo-haptics'
import { useQuery } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Button, Card, Chip, ErrorNote, H2, Label, PoweredByCoinGecko, Row, Stat, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { MAINNET_USDC_MINT, WSOL_MINT } from '@/constants/app-config'
import { usePrices, assetCoinId } from '@/hooks/use-prices'
import { getTopPools } from '@/lib/coingecko'
import { buildPaymentTx, getUsdcBalance, makeQuote } from '@/lib/pay'
import { addPayment } from '@/lib/history'
import { PayAsset, parseScanned } from '@/lib/payment-request'
import { priceImpact } from '@/lib/safety'
import { fmtCrypto, fmtFiat, fmtPct, short } from '@/lib/format'
import { useNetwork } from '@/features/network/use-network'

const QUOTE_TTL = 30

export default function PayScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<Record<string, string>>()
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork, getExplorerUrl } = useNetwork()
  const prices = usePrices()

  const parsed = useMemo(() => {
    const q = new URLSearchParams(params as Record<string, string>).toString()
    return parseScanned(`dallopay://pay?${q}`)
  }, [params])
  const request = parsed.kind === 'payment' ? parsed.request : null

  const [asset, setAsset] = useState<PayAsset>(request?.asset ?? 'SOL')
  const [lockedAt, setLockedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [step, setStep] = useState<'review' | 'signing' | 'confirming' | 'done'>('review')
  const [sig, setSig] = useState<string | null>(null)
  const [err, setErr] = useState<unknown>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, QUOTE_TTL - Math.floor((now - lockedAt) / 1000))
  useEffect(() => {
    if (left === 0 && step === 'review') {
      prices.refetch().then(() => setLockedAt(Date.now()))
    }
  }, [left, step, prices])

  const coin = assetCoinId(asset)
  const fiat = request?.currency === 'usd' ? 'usd' : 'krw'
  const priceFiat = prices.data?.[coin]?.[fiat]
  const priceUsd = prices.data?.[coin]?.usd
  const change = prices.data?.[coin]?.[`${fiat}_24h_change`]

  const quote = useMemo(() => {
    if (!request) return null
    if (request.currency === 'token') {
      // Solana Pay: amount is already in asset units
      return priceUsd ? makeQuote(asset, request.amount, 1, priceUsd) : null
    }
    if (!priceFiat || !priceUsd) return null
    return makeQuote(asset, request.amount, priceFiat, priceUsd)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, asset, priceFiat, priceUsd, lockedAt])

  const usdValue = quote ? quote.cryptoAmount * quote.usdPrice : 0

  const liquidity = useQuery({
    queryKey: ['pay-liquidity', asset],
    queryFn: () => getTopPools(asset === 'SOL' ? WSOL_MINT : MAINNET_USDC_MINT),
    staleTime: 60_000,
  })
  const topReserve = liquidity.data?.[0]?.reserveUsd ?? 0
  const impact = topReserve ? priceImpact(usdValue, topReserve) : null

  const balance = useQuery({
    queryKey: ['pay-balance', asset, account?.address.toBase58(), selectedNetwork.id],
    enabled: !!account,
    queryFn: async () =>
      asset === 'SOL' ? (await connection.getBalance(account!.address)) / LAMPORTS_PER_SOL : getUsdcBalance(connection, account!.address),
  })
  const insufficient = !!quote && balance.data !== undefined && balance.data < quote.cryptoAmount + (asset === 'SOL' ? 0.00001 : 0)

  async function pay() {
    if (!request || !quote) return
    setErr(null)
    try {
      let payer = account?.address
      if (!payer) payer = (await connect()).publicKey
      setStep('signing')
      const memo = `DalloPay|${request.memo ?? 'payment'}|${fmtFiat(request.amount, request.currency)}`
      const { tx, minContextSlot, latestBlockhash } = await buildPaymentTx({
        connection,
        payer: payer!,
        to: new PublicKey(request.to),
        quote,
        memo,
      })
      const signature = await signAndSendTransactions(tx, minContextSlot)
      setSig(signature)
      setStep('confirming')
      await connection.confirmTransaction({ signature, ...latestBlockhash }, 'confirmed')
      await addPayment({
        signature,
        ts: Date.now(),
        merchant: request.to,
        label: request.label,
        fiatAmount: request.amount,
        currency: request.currency,
        asset,
        cryptoAmount: quote.cryptoAmount,
        usdPriceAtPay: quote.usdPrice,
        cluster: selectedNetwork.id,
      })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setStep('done')
    } catch (e) {
      setErr(e)
      setStep('review')
    }
  }

  if (!request) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 16, gap: 12 }}>
        <H2>Invalid payment request</H2>
        <Sub>{parsed.kind === 'invalid' ? parsed.reason : 'Unknown'}</Sub>
        <Button title="Back" onPress={() => router.back()} />
      </SafeAreaView>
    )
  }

  if (step === 'done' && sig && quote) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <LinearGradient colors={[C.green, C.teal]} style={{ width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={64} color="#061018" />
          </LinearGradient>
          <Text style={{ color: C.text, fontSize: 30, fontWeight: '900' }}>Paid {fmtFiat(request.amount, request.currency)}</Text>
          <Sub style={{ textAlign: 'center' }}>
            {fmtCrypto(quote.cryptoAmount, asset)} sent to {request.label || short(request.to)} on Solana {selectedNetwork.label}
          </Sub>
          <Card style={{ alignSelf: 'stretch' }}>
            <Label>Transaction signature</Label>
            <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 12 }}>{sig}</Text>
            <Button title="View on Solana Explorer" icon="open-outline" variant="dark" onPress={() => Linking.openURL(getExplorerUrl(`tx/${sig}`))} />
          </Card>
          <Button title="Done" icon="home" style={{ alignSelf: 'stretch' }} onPress={() => router.replace('/')} />
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="close" size={28} color={C.text} />
          </Pressable>
          <Chip text={`Solana ${selectedNetwork.label}`} icon="git-network" color={C.purple} />
        </Row>

        <LinearGradient colors={['#1B2B4A', '#122036']} style={{ borderRadius: R.xl, padding: 20, gap: 6, borderWidth: 1, borderColor: C.border }}>
          <Row style={{ gap: 10 }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.green + '22', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="storefront" size={22} color={C.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{request.label || 'Merchant'}</Text>
              <Text style={{ color: C.sub, fontFamily: 'monospace', fontSize: 12 }}>{short(request.to, 6)}</Text>
            </View>
          </Row>
          <Label style={{ marginTop: 10 }}>Amount due</Label>
          <Text style={{ color: C.text, fontSize: 40, fontWeight: '900', letterSpacing: -1 }}>
            {request.currency === 'token' ? fmtCrypto(request.amount, asset) : fmtFiat(request.amount, request.currency)}
          </Text>
          {request.memo ? <Sub>Order {request.memo}</Sub> : null}
        </LinearGradient>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Pay with</H2>
            <Chip text={`quote ${left}s`} icon="timer" color={left > 10 ? C.green : C.amber} />
          </Row>
          <Row style={{ gap: 10 }}>
            {(['SOL', 'USDC'] as PayAsset[]).map((a) => (
              <Pressable
                key={a}
                onPress={() => {
                  setAsset(a)
                  setLockedAt(Date.now())
                }}
                style={{
                  flex: 1,
                  padding: 14,
                  borderRadius: R.md,
                  borderWidth: 2,
                  borderColor: asset === a ? C.green : C.border,
                  backgroundColor: asset === a ? C.green + '14' : C.bg2,
                }}
              >
                <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>{a}</Text>
                <Text style={{ color: C.sub, fontSize: 12 }}>{a === 'SOL' ? 'Native SOL' : 'USDC (devnet mint)'}</Text>
              </Pressable>
            ))}
          </Row>
          {prices.error ? <ErrorNote error={prices.error} /> : null}
          <View style={{ backgroundColor: C.bg2, borderRadius: R.md, padding: 14, gap: 10 }}>
            <Label>You pay</Label>
            <Text style={{ color: C.green, fontSize: 28, fontWeight: '900' }}>{quote ? fmtCrypto(quote.cryptoAmount, asset) : 'Fetching rate…'}</Text>
            <Row style={{ gap: 10 }}>
              <Stat label={`1 ${asset}`} value={priceFiat ? fmtFiat(priceFiat, fiat) : '…'} sub={fmtPct(change) + ' 24h'} />
              <Stat label="USD value" value={quote ? fmtFiat(usdValue, 'usd') : '…'} />
            </Row>
          </View>
          <Row style={{ gap: 8 }}>
            <Ionicons name={impact !== null && impact > 0.01 ? 'warning' : 'water'} size={16} color={impact !== null && impact > 0.01 ? C.amber : C.teal} />
            <Text style={{ color: C.sub, fontSize: 12, flex: 1 }}>
              {impact === null
                ? 'Checking Solana pool liquidity…'
                : `Top ${asset} pool liquidity ${fmtFiat(topReserve, 'usd')} · est. slippage if swapped ${(impact * 100).toFixed(4)}% — ${impact > 0.01 ? 'HIGH' : 'low'}`}
            </Text>
          </Row>
          <PoweredByCoinGecko compact />
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Wallet</H2>
            {account ? <Chip text={short(account.address.toBase58())} icon="wallet" color={C.purple} /> : <Chip text="not connected" color={C.amber} />}
          </Row>
          {account ? (
            <Sub>
              Balance: {balance.data !== undefined ? fmtCrypto(balance.data, asset) : '…'}
              {insufficient ? '  — not enough. Airdrop devnet SOL on Home' + (asset === 'USDC' ? ' or get devnet USDC at faucet.circle.com' : '') : ''}
            </Sub>
          ) : (
            <Sub>Your wallet opens via Mobile Wallet Adapter to approve.</Sub>
          )}
        </Card>

        <ErrorNote error={err} />

        <Button
          testID="pay"
          title={
            step === 'signing' ? 'Approve in wallet…' : step === 'confirming' ? 'Confirming on Solana…' : account ? `Pay ${quote ? fmtCrypto(quote.cryptoAmount, asset) : ''}` : 'Connect & Pay'
          }
          icon="flash"
          loading={step === 'signing' || step === 'confirming'}
          disabled={!quote || insufficient}
          onPress={pay}
        />
        <Sub style={{ textAlign: 'center', fontSize: 11 }}>Signed with signAndSendTransactions via Mobile Wallet Adapter · memo recorded on-chain</Sub>
      </ScrollView>
    </SafeAreaView>
  )
}
