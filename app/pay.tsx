import { useEffect, useMemo, useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { useQuery } from '@tanstack/react-query'
import { LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Button, Card, Chip, ErrorNote, H2, Label, PoweredByCoinGecko, Row, Stat, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { MAINNET_USDC_MINT, PAY_WITH_TOKENS, WSOL_MINT } from '@/constants/app-config'
import { CircuitBreakerModal, CircuitBreakerPanel } from '@/components/circuit-breaker'
import { getNewLaunchToken, guardPayment } from '@/lib/guard'
import { usePrices, assetCoinId } from '@/hooks/use-prices'
import { getTopPools } from '@/lib/coingecko'
import { buildPaymentTx, getUsdcBalance, makeQuote } from '@/lib/pay'
import { addPayment } from '@/lib/history'
import { isVip, useVipPass } from '@/lib/vip'
import { buildSettlement, FEE_POLICY, FEE_VAULT, feeFor, newReference, uiAmount } from '@/lib/settle'
import { biometricGate, BiometricResult } from '@/lib/biometric'
import { PayAsset, parseScanned } from '@/lib/payment-request'
import { fmtCompact, priceImpact } from '@/lib/safety'
import { fmtCrypto, fmtFiat, fmtPct, short } from '@/lib/format'
import { useNetwork } from '@/features/network/use-network'
import { recipientAddress, useRecipient } from '@/hooks/use-recipient'
import { RecipientLine } from '@/components/recipient-line'
import { notifyPaymentConfirmed } from '@/lib/notify'
import { posFeedback } from '@/lib/feedback'
import { describeWalletError, WalletHelp } from '@/components/wallet-help'
import { useOnline } from '@/hooks/use-online'
import { PickTarget, TokenRecommendations } from '@/components/token-recommendations'

const QUOTE_TTL = 30

/**
 * A new dallopay:// link or NFC tap that arrives while this screen is open only changes the route's params,
 * so the screen is remounted per request: amount, token and the order's reference never carry over
 * from the previous request.
 */
export default function PayScreenRoute() {
  const params = useLocalSearchParams<Record<string, string>>()
  return <PayScreen key={new URLSearchParams(params as Record<string, string>).toString()} />
}

function PayScreen() {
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
  // `.skr` / `.sol` names resolve on mainnet before anything can be signed
  const recipient = useRecipient(request?.to)
  const payTo = recipientAddress(recipient)
  const online = useOnline()

  const [asset, setAsset] = useState<PayAsset>(request?.asset ?? 'SOL')
  const [lockedAt, setLockedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const [step, setStep] = useState<'review' | 'biometric' | 'signing' | 'confirming' | 'done'>('review')
  // a merchant-chosen reference (POS mode) is kept, so the merchant's phone can watch for it
  const [reference, setReference] = useState(() => (request?.reference ? new PublicKey(request.reference) : newReference()))
  const [bio, setBio] = useState<BiometricResult | null>(null)
  const [paid, setPaid] = useState<{ asset: PayAsset; amount: number; feeUnits: bigint; settledUsdc: boolean } | null>(null)
  const [refFound, setRefFound] = useState<'idle' | 'checking' | 'found' | 'missing'>('idle')
  const [sig, setSig] = useState<string | null>(null)
  const [err, setErr] = useState<unknown>(null)
  // Pay-With-Anything: a long-tail SPL token the customer wants to pay with
  const [payWith, setPayWith] = useState<{ mint: string; symbol: string } | null>(() => {
    if (!request?.paywith) return null
    const known = PAY_WITH_TOKENS.find((t) => t.mint === request.paywith)
    return { mint: request.paywith, symbol: known?.label ?? short(request.paywith) }
  })
  const [blockOpen, setBlockOpen] = useState(false)
  // v1.4: until the customer chooses, a recommended SOL / USDC from the wallet ranking is selected for them
  // (never for a Solana Pay amount in token units, where switching the asset would change what is paid)
  const [touched, setTouched] = useState(() => !!request?.paywith || request?.currency === 'token')
  // a checkout opened with a token already chosen (alert, link, NFC) shows that token's verdict first;
  // fixed per request (the screen remounts per request), so tapping a row never moves the cards
  const [rankFirst] = useState(() => !request?.paywith)
  const [blockSeen, setBlockSeen] = useState<string | null>(null)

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

  // USD value of the bill, for the Circuit Breaker's slippage check
  const usdcKrw = prices.data?.['usd-coin']?.krw
  const billUsd = !request
    ? 0
    : request.currency === 'usd'
      ? request.amount
      : request.currency === 'krw'
        ? usdcKrw
          ? request.amount / usdcKrw
          : 0
        : usdValue
  const newLaunch = useQuery({ queryKey: ['new-launch'], queryFn: getNewLaunchToken, staleTime: 120_000 })
  const guard = useQuery({
    queryKey: ['guard', payWith?.mint, Math.round(billUsd * 100)],
    enabled: !!payWith && billUsd > 0,
    queryFn: () => guardPayment(payWith!.mint, billUsd),
    staleTime: 20_000,
    retry: 0,
  })
  const decision = payWith ? guard.data : undefined
  const blocked = !!payWith && (!decision || decision.verdict === 'BLOCK')
  const paySymbol = decision?.token?.symbol || payWith?.symbol || ''
  // Open the block modal once per new BLOCK verdict (state adjusted during render, not in an effect)
  const blockKey = decision?.verdict === 'BLOCK' ? `${payWith?.mint}:${decision.score}` : null
  if (blockKey && blockKey !== blockSeen) {
    setBlockSeen(blockKey)
    setBlockOpen(true)
  }
  useEffect(() => {
    if (blockSeen) posFeedback('blocked')
  }, [blockSeen])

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

  // SGT VIP tier (SIWS-verified Seeker Genesis Token holder): 0% DalloPay fee + priority settlement
  const vipPass = useVipPass(account?.address.toBase58())
  const vip = isVip(vipPass.data)

  // Pay-With-Any-Token: the merchant is settled in EXACT USDC. Mainnet route via Jupiter, dry-run proof.
  const usdcQuote = useMemo(() => quoteFor('USDC'), [request, prices.data, lockedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const settle = useQuery({
    queryKey: ['settle', payWith?.mint, usdcQuote?.baseUnits.toString(), vip, reference.toBase58()],
    enabled: !!payWith && decision?.verdict === 'ALLOW' && !!usdcQuote && !!payTo,
    queryFn: () =>
      buildSettlement({
        input: payWith!.mint,
        usdc: Number(usdcQuote!.baseUnits) / 1e6,
        payer: account?.address.toBase58() ?? payTo!,
        merchant: payTo!,
        reference: reference.toBase58(),
        vip,
        memo: `DalloPay|${request!.memo ?? 'payment'}|ref=${reference.toBase58().slice(0, 8)}`,
      }),
    staleTime: 25_000,
    retry: 1,
  })
  const usdcBal = useQuery({
    queryKey: ['pay-usdc-balance', account?.address.toBase58(), selectedNetwork.id],
    enabled: !!account && !!payWith,
    queryFn: () => getUsdcBalance(connection, account!.address),
  })
  // devnet settlement leg of Pay-With-Any-Token: exact USDC when the wallet has devnet USDC, else SOL
  const settleAsset: PayAsset = payWith ? (usdcQuote && (usdcBal.data ?? 0) >= usdcQuote.cryptoAmount * (1 + FEE_POLICY.standardBps / 10_000) ? 'USDC' : 'SOL') : asset
  const settleQuote = payWith ? (settleAsset === 'USDC' ? usdcQuote : quoteFor('SOL')) : quote
  const feeUnits = settleQuote ? feeFor(settleQuote.baseUnits, vip) : 0n
  const feeUi = settleQuote ? Number(feeUnits) / 10 ** (settleQuote.asset === 'SOL' ? 9 : 6) : 0
  const payInUi = settle.data && decision?.token ? uiAmount(settle.data.quote.inAmount, decision.token.decimals) : null

  function quoteFor(a: PayAsset) {
    if (!request) return null
    const c = prices.data?.[assetCoinId(a)]
    if (!c?.usd) return null
    if (request.currency === 'token') return makeQuote(a, request.amount, 1, c.usd)
    const f = c[fiat]
    return f ? makeQuote(a, request.amount, f, c.usd) : null
  }

  const pickTarget: PickTarget | null = payWith ? { kind: 'token', mint: payWith.mint, symbol: payWith.symbol } : { kind: 'asset', asset }
  function onPick(t: PickTarget, how: 'tap' | 'auto') {
    if (how === 'tap') setTouched(true)
    if (t.kind === 'asset') {
      setPayWith(null)
      setAsset(t.asset)
    } else {
      setPayWith({ mint: t.mint, symbol: t.symbol })
      setAsset('SOL') // devnet settlement leg
    }
    setLockedAt(Date.now())
  }

  async function pay(override?: PayAsset) {
    const a = override ?? (payWith ? settleAsset : asset)
    const q = override ? quoteFor(override) : payWith ? settleQuote : quote
    if (!request || !q) return
    if (!payTo) {
      setErr(Object.assign(new Error(recipient.state === 'failed' ? `${recipient.name}: ${recipient.error.message}` : 'Recipient is not resolved yet'), { name: 'AppError' }))
      return
    }
    if (online === false) {
      setErr(Object.assign(new Error('You are offline. Nothing was signed; reconnect and try again.'), { name: 'AppError' }))
      posFeedback('offline')
      return
    }
    // Fail-closed: a guarded token may only be paid after an ALLOW verdict.
    if (!override && blocked) {
      setBlockOpen(true)
      return
    }
    setErr(null)
    try {
      // 1) Circuit Breaker passed (above)  2) Android BiometricPrompt  3) Mobile Wallet Adapter signature
      setStep('biometric')
      const b = await biometricGate(`Pay ${request.currency === 'token' ? fmtCrypto(request.amount, a) : fmtFiat(request.amount, request.currency)} to ${request.label || (recipient.state === 'resolved' ? recipient.name : short(payTo))}`)
      setBio(b)
      if (!b.ok) {
        setErr(Object.assign(new Error(b.reason), { name: 'BiometricError' }))
        setStep('review')
        return
      }
      let payer = account?.address
      if (!payer) payer = (await connect()).publicKey
      setStep('signing')
      const guardTag = payWith && decision
        ? override
          ? `|guard=BLOCK:${paySymbol}->${a}`
          : `|paywith=${paySymbol}|guard=${decision.score}`
        : ''
      const jupTag = !override && payWith && settle.data ? `|jup=${settle.data.quote.inAmount}:${paySymbol}->${settle.data.quote.merchantUsdc}USDC` : ''
      const tierTag = vip ? '|tier=SGT_VIP' : '|tier=STD'
      const memo = `DalloPay|${request.memo ?? 'payment'}|${fmtFiat(request.amount, request.currency)}${guardTag}${jupTag}${tierTag}`
      // the SOL fee vault must exist (rent-exempt) before it can take a small fee; the first fee opens it
      let fee = feeFor(q.baseUnits, vip)
      if (fee > 0n && a === 'SOL') {
        const vaultLamports = await connection.getBalance(new PublicKey(FEE_VAULT)).catch(() => 0)
        if (vaultLamports === 0) fee = fee > 890_880n ? fee : 890_880n
      }
      const { tx, minContextSlot, latestBlockhash } = await buildPaymentTx({
        connection,
        payer: payer!,
        to: new PublicKey(payTo),
        quote: q,
        memo,
        reference,
        feeUnits: fee,
        priorityMicroLamports: vip ? FEE_POLICY.vipPriorityMicroLamports : undefined,
      })
      const signature = await signAndSendTransactions(tx, minContextSlot)
      setSig(signature)
      setStep('confirming')
      await connection.confirmTransaction({ signature, ...latestBlockhash }, 'confirmed')
      await addPayment({
        signature,
        ts: Date.now(),
        merchant: payTo,
        label: request.label || (recipient.state === 'resolved' ? recipient.name : undefined),
        fiatAmount: request.amount,
        currency: request.currency,
        asset: a,
        cryptoAmount: q.cryptoAmount,
        usdPriceAtPay: q.usdPrice,
        cluster: selectedNetwork.id,
      })
      posFeedback('paid')
      notifyPaymentConfirmed({
        amountLabel: request.currency === 'token' ? fmtCrypto(request.amount, a) : fmtFiat(request.amount, request.currency),
        to: request.label || (recipient.state === 'resolved' ? recipient.name : short(payTo)),
        crypto: fmtCrypto(q.cryptoAmount, a),
        signature,
      }).catch(() => {})
      setPaid({ asset: a, amount: q.cryptoAmount, feeUnits: fee, settledUsdc: a === 'USDC' })
      setStep('done')
    } catch (e) {
      setErr(e)
      setStep('review')
      if (!request.reference) setReference(newReference())
    }
  }

  async function checkReference() {
    setRefFound('checking')
    try {
      const found = await connection.getSignaturesForAddress(reference, { limit: 5 }, 'confirmed')
      setRefFound(found.some((f) => f.signature === sig) ? 'found' : 'missing')
    } catch {
      setRefFound('missing')
    }
  }

  if (!request) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 16, gap: 12 }}>
        <H2>Invalid payment request</H2>
        <Sub>{parsed.kind === 'invalid' ? parsed.reason : 'Unknown'}</Sub>
        <Button title="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </SafeAreaView>
    )
  }

  if (step === 'done' && sig && paid) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flex: 1, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <LinearGradient colors={[C.green, C.teal]} style={{ width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={64} color="#061018" />
          </LinearGradient>
          <Text style={{ color: C.text, fontSize: 30, fontWeight: '900' }}>Paid {fmtFiat(request.amount, request.currency)}</Text>
          <Sub style={{ textAlign: 'center' }}>
            {paid.settledUsdc ? 'Merchant settled in exactly ' : ''}
            {fmtCrypto(paid.amount, paid.asset)} sent to {request.label || (recipient.state === 'resolved' ? recipient.name : short(payTo ?? request.to))} on Solana {selectedNetwork.label}
          </Sub>
          <Row style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {vip ? <Chip text="SGT VIP · 0% fee · priority" icon="ribbon" color={C.green} /> : <Chip text={`fee ${fmtCrypto(Number(paid.feeUnits) / 10 ** (paid.asset === 'SOL' ? 9 : 6), paid.asset)}`} color={C.sub} />}
            {bio?.ok ? <Chip text={bio.method === 'not_enrolled' ? 'no screen lock · wallet approval only' : `${bio.method === 'biometric' ? 'biometric' : 'device PIN'} ✓ → MWA`} icon="finger-print" color={bio.method === 'not_enrolled' ? C.amber : C.teal} /> : null}
            {payWith && decision ? <Chip text={`guard ${decision.score}/100`} icon="shield-checkmark" color={C.green} /> : null}
          </Row>
          <Card style={{ alignSelf: 'stretch' }}>
            <Label>Solana Pay reference</Label>
            <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 12 }}>{reference.toBase58()}</Text>
            <Button
              title={refFound === 'found' ? 'Found on-chain by reference ✓' : refFound === 'missing' ? 'Not indexed yet — check again' : 'Verify payment by reference'}
              icon="search"
              variant="dark"
              loading={refFound === 'checking'}
              onPress={checkReference}
            />
            <Label>Transaction signature</Label>
            <Text style={{ color: C.text, fontFamily: 'monospace', fontSize: 12 }}>{sig}</Text>
            <Button title="View on Solana Explorer" icon="open-outline" variant="dark" onPress={() => Linking.openURL(getExplorerUrl(`tx/${sig}`))} />
          </Card>
          <Button title="Done" icon="home" style={{ alignSelf: 'stretch' }} onPress={() => router.replace('/')} />
        </View>
      </SafeAreaView>
    )
  }

  const rankCard = (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Best way to pay</H2>
        <Chip text="guarded" icon="shield-checkmark" color={C.teal} />
      </Row>
      <TokenRecommendations
        owner={account?.address}
        connection={connection}
        network={selectedNetwork.id}
        networkLabel={selectedNetwork.label}
        billUsd={billUsd}
        newLaunch={newLaunch.data}
        selected={pickTarget}
        autoPick={!touched}
        onPick={onPick}
        onPayUsdc={() => {
          setTouched(true)
          setPayWith(null)
          setAsset('USDC')
          pay('USDC')
        }}
        onConnect={() => connect().catch((e) => setErr(e))}
      />
    </Card>
  )

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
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
              <RecipientLine recipient={recipient} />
            </View>
          </Row>
          <Label style={{ marginTop: 10 }}>Amount due</Label>
          <Text style={{ color: C.text, fontSize: 40, fontWeight: '900', letterSpacing: -1 }}>
            {request.currency === 'token' ? fmtCrypto(request.amount, asset) : fmtFiat(request.amount, request.currency)}
          </Text>
          {request.memo ? <Sub>Order {request.memo}</Sub> : null}
        </LinearGradient>

        {rankFirst ? rankCard : null}
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Pay with</H2>
            <Chip text={`quote ${left}s`} icon="timer" color={left > 10 ? C.green : C.amber} />
          </Row>
          <Row style={{ gap: 10 }}>
            {(['SOL', 'USDC'] as PayAsset[]).map((a) => {
              const on = !payWith && asset === a
              return (
                <Pressable
                  key={a}
                  onPress={() => onPick({ kind: 'asset', asset: a }, 'tap')}
                  style={{
                    flex: 1,
                    padding: 14,
                    borderRadius: R.md,
                    borderWidth: 2,
                    borderColor: on ? C.green : C.border,
                    backgroundColor: on ? C.green + '14' : C.bg2,
                  }}
                >
                  <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>{a}</Text>
                  <Text style={{ color: C.sub, fontSize: 12 }}>{a === 'SOL' ? 'Native SOL' : 'USDC (devnet mint)'}</Text>
                </Pressable>
              )
            })}
          </Row>
          <Label>Pay with anything · guarded</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...PAY_WITH_TOKENS, ...(newLaunch.data ? [{ label: `🔥 ${newLaunch.data.symbol}`, mint: newLaunch.data.mint }] : [])].map((t) => {
              const on = payWith?.mint === t.mint
              return (
                <Pressable
                  key={t.mint}
                  testID={`paywith-${t.label}`}
                  onPress={() => onPick({ kind: 'token', mint: t.mint, symbol: t.label.replace('🔥 ', '') }, 'tap')}
                  style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1.5, borderColor: on ? C.amber : C.border, backgroundColor: on ? C.amber + '1A' : C.bg2 }}
                >
                  <Text style={{ color: on ? C.amber : C.text, fontWeight: '800' }}>{t.label}</Text>
                </Pressable>
              )
            })}
          </ScrollView>
          {payWith ? <CircuitBreakerPanel decision={decision} loading={guard.isLoading} symbol={payWith.symbol} /> : null}
          {prices.error ? <ErrorNote error={prices.error} /> : null}
          <View style={{ backgroundColor: C.bg2, borderRadius: R.md, padding: 14, gap: 10 }}>
            <Label>You pay</Label>
            {payWith ? (
              <>
                <Text style={{ color: blocked ? C.dim : C.amber, fontSize: 28, fontWeight: '900' }}>
                  {payInUi ? `${fmtCompact(payInUi)} ${paySymbol}` : decision?.tokenAmount ? `≈ ${fmtCompact(decision.tokenAmount)} ${paySymbol}` : blocked && decision ? `${paySymbol} blocked` : 'Checking…'}
                </Text>
                <Sub style={{ fontSize: 11 }}>
                  Merchant receives exactly {usdcQuote ? fmtCrypto(usdcQuote.cryptoAmount, 'USDC') : '…'} — Jupiter ExactOut swap on mainnet (dry-run below); the devnet leg settles with the same reference.
                </Sub>
              </>
            ) : (
              <Text style={{ color: C.green, fontSize: 28, fontWeight: '900' }}>{quote ? fmtCrypto(quote.cryptoAmount, asset) : 'Fetching rate…'}</Text>
            )}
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

        {rankFirst ? null : rankCard}

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Settlement</H2>
            {vip ? <Chip text="SGT VIP" icon="ribbon" color={C.green} /> : <Chip text="Standard" color={C.sub} />}
          </Row>
          <Row style={{ gap: 10 }}>
            <Stat label="DalloPay fee" value={vip ? '0%' : `${FEE_POLICY.standardBps / 100}%`} sub={settleQuote ? (vip ? 'waived for Seeker owners' : `≈ ${fmtCrypto(feeUi, settleQuote.asset)}`) : '…'} color={vip ? C.green : undefined} />
            <Stat label="Settlement" value={vip ? 'Priority' : 'Normal'} sub={vip ? `${FEE_POLICY.vipPriorityMicroLamports / 1000}k µlamports/CU` : 'base fee only'} color={vip ? C.green : undefined} />
          </Row>
          {!vip ? <Sub style={{ fontSize: 12 }}>Verify a Seeker Genesis Token on Home to unlock 0% fee and priority settlement.</Sub> : <Sub style={{ fontSize: 12 }}>SGT {short(vipPass.data?.sgtMints[0] ?? '', 5)} · verified {vipPass.data?.source === 'device' ? 'signature server-side, SGT read on-device' : 'server-side'}</Sub>}
          {payWith && decision?.verdict === 'ALLOW' ? (
            <View style={{ backgroundColor: C.bg2, borderRadius: R.md, padding: 12, gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Label>Jupiter → exact USDC</Label>
                {settle.data?.simulation.ok ? <Chip text="mainnet dry-run ✓" icon="flask" color={C.green} /> : settle.isLoading ? <Chip text="routing…" color={C.sub} /> : settle.error || settle.data?.simulation.ok === false ? <Chip text="dry-run failed" color={C.amber} /> : null}
              </Row>
              {settle.data ? (
                <>
                  <Text style={{ color: C.text, fontWeight: '800' }}>
                    {payInUi ? fmtCompact(payInUi) : settle.data.quote.inAmount} {paySymbol} → {settle.data.quote.merchantUsdc} USDC
                  </Text>
                  <Sub style={{ fontSize: 11 }}>
                    Route {settle.data.quote.route.join(' → ') || 'Jupiter'} · ExactOut · slippage {settle.data.quote.slippageBps / 100}% · impact {(settle.data.quote.priceImpactPct * 100).toFixed(3)}%
                  </Sub>
                  {settle.data.simulation.ok ? (
                    <Sub style={{ fontSize: 11, color: C.green }}>
                      simulateTransaction on mainnet: merchant USDC {settle.data.simulation.merchantUsdcDelta} {settle.data.simulation.exact ? '(exact)' : ''} · {settle.data.simulation.unitsConsumed} CU ·{' '}
                      {settle.data.simulation.simulatedAs === 'public_holder_dry_run' ? 'dry-run as a public holder (read-only)' : 'as your wallet'}
                    </Sub>
                  ) : null}
                  <Sub style={{ fontSize: 11 }}>
                    Devnet leg: {settleAsset === 'USDC' ? `exactly ${usdcQuote ? fmtCrypto(usdcQuote.cryptoAmount, 'USDC') : '…'} (devnet USDC)` : `${settleQuote ? fmtCrypto(settleQuote.cryptoAmount, 'SOL') : '…'} SOL — no devnet USDC in this wallet`} with Solana Pay reference {short(reference.toBase58(), 4)}
                  </Sub>
                </>
              ) : settle.error ? (
                <ErrorNote error={settle.error} />
              ) : (
                <Sub style={{ fontSize: 11 }}>Asking Jupiter for an ExactOut route…</Sub>
              )}
            </View>
          ) : null}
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

        {err && describeWalletError(err).kind !== 'other' ? <WalletHelp error={err} onRetry={() => pay()} /> : <ErrorNote error={err} />}
        {online === false ? <ErrorNote error={new Error('Offline: quotes are paused and nothing can be signed until you reconnect.')} /> : null}

        <Button
          testID="pay"
          title={
            step === 'biometric'
              ? 'Confirm with biometrics…'
              : step === 'signing'
              ? 'Approve in wallet…'
              : step === 'confirming'
                ? 'Confirming on Solana…'
                : payWith && blocked
                  ? decision
                    ? 'Blocked by Circuit Breaker — see safe route'
                    : 'Checking token safety…'
                  : payWith && (payInUi || decision?.tokenAmount)
                    ? `Pay ${fmtCompact(payInUi ?? decision!.tokenAmount!)} ${paySymbol} → USDC`
                    : !payTo
                      ? recipient.state === 'failed'
                        ? `${recipient.name} did not resolve`
                        : 'Resolving recipient…'
                      : account
                      ? `Pay ${quote ? fmtCrypto(quote.cryptoAmount, asset) : ''}`
                      : 'Connect & Pay'
          }
          icon="flash"
          loading={step === 'biometric' || step === 'signing' || step === 'confirming'}
          disabled={!settleQuote || !payTo || online === false || (!payWith && insufficient) || (!!payWith && guard.isLoading)}
          onPress={() => pay()}
        />
        <Sub style={{ textAlign: 'center', fontSize: 11 }}>Circuit Breaker → BiometricPrompt → signAndSendTransactions (MWA) · Solana Pay reference + memo on-chain</Sub>
      </ScrollView>
      <CircuitBreakerModal
        visible={blockOpen}
        decision={decision}
        symbol={paySymbol}
        amountLabel={request.currency === 'token' ? fmtCrypto(request.amount, asset) : fmtFiat(request.amount, request.currency)}
        onClose={() => setBlockOpen(false)}
        onPayUsdc={() => {
          setBlockOpen(false)
          setPayWith(null)
          setAsset('USDC')
          pay('USDC')
        }}
        onPaySol={() => {
          setBlockOpen(false)
          setPayWith(null)
          setAsset('SOL')
          pay('SOL')
        }}
      />
    </SafeAreaView>
  )
}
