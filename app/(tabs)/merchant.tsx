import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import QRCode from 'react-native-qrcode-svg'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { Button, Card, Chip, H1, H2, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { DEMO_MERCHANT } from '@/constants/app-config'
import { usePrices, assetCoinId } from '@/hooks/use-prices'
import { buildPaymentUrl, PayAsset, PaymentRequest, requestToParams } from '@/lib/payment-request'
import { writeNfcPayload } from '@/lib/nfc'
import { fmtCrypto, fmtFiat, short } from '@/lib/format'
import { Keypair, PublicKey } from '@solana/web3.js'
import { useQuery } from '@tanstack/react-query'
import { Ionicons } from '@expo/vector-icons'
import { RecipientLine } from '@/components/recipient-line'
import { recipientAddress, useRecipient } from '@/hooks/use-recipient'
import { posFeedback } from '@/lib/feedback'
import { notifyPaymentReceived } from '@/lib/notify'
import type { Fiat } from '@/lib/coingecko'

const PRESETS: Record<Fiat, number[]> = { krw: [4500, 12000, 50000], usd: [3.5, 10, 25] }

export default function MerchantScreen() {
  const router = useRouter()
  const { account, connection } = useMobileWallet()
  const prices = usePrices()
  const [currency, setCurrency] = useState<Fiat>('krw')
  const [amount, setAmount] = useState('12000')
  const [asset, setAsset] = useState<PayAsset>('SOL')
  const [label, setLabel] = useState('Seoul Coffee')
  const [useDemo, setUseDemo] = useState(!account)
  const [receiveBy, setReceiveBy] = useState<'wallet' | 'name'>('wallet')
  const [domain, setDomain] = useState('')
  // one Solana Pay reference per order: the customer's payment carries it, and this phone watches for it
  const [reference, setReference] = useState(() => Keypair.generate().publicKey.toBase58())
  const [watching, setWatching] = useState(false)
  const [received, setReceived] = useState<string | null>(null)
  const [nfcMsg, setNfcMsg] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const [orderId] = useState(() => `DLP-${Date.now().toString(36).slice(-6).toUpperCase()}`)

  const named = useRecipient(receiveBy === 'name' ? domain : undefined)
  const to = receiveBy === 'name' ? (recipientAddress(named) ? named.state === 'resolved' ? named.name : domain.trim() : '') : !useDemo && account ? account.address.toBase58() : DEMO_MERCHANT
  const amt = Number(amount)
  const req: PaymentRequest | null =
    amt > 0 && to ? { to, amount: amt, currency, asset, label: label || undefined, memo: orderId, reference } : null
  const url = req ? buildPaymentUrl(req) : ''
  const price = prices.data?.[assetCoinId(asset)]?.[currency]
  const cryptoPreview = price && amt > 0 ? amt / price : null

  // POS: watch devnet for a transaction that carries this order's reference
  useQuery({
    queryKey: ['pos-watch', reference],
    enabled: watching && !received,
    refetchInterval: 3_000,
    queryFn: async () => {
      const sigs = await connection.getSignaturesForAddress(new PublicKey(reference), { limit: 1 }, 'confirmed')
      const found = sigs[0]?.signature ?? null
      if (found && req) {
        setReceived(found)
        setWatching(false)
        posFeedback('paid')
        notifyPaymentReceived({ amountLabel: fmtFiat(req.amount, req.currency === 'usd' ? 'usd' : 'krw'), label: req.label }).catch(() => {})
      }
      return found
    },
  })

  function newOrder() {
    setReference(Keypair.generate().publicKey.toBase58())
    setReceived(null)
    setWatching(false)
  }

  async function writeTag() {
    if (!url) return
    setWriting(true)
    setNfcMsg('Hold an NFC sticker/card to the back of the phone…')
    try {
      await writeNfcPayload(url)
      setNfcMsg('Tag written — customers can now tap to pay.')
    } catch (e) {
      setNfcMsg(e instanceof Error ? e.message : 'NFC write cancelled')
    } finally {
      setWriting(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Row style={{ justifyContent: 'space-between' }}>
          <H1>Merchant</H1>
          <Chip text="Fiat-priced QR" icon="qr-code" color={C.green} />
        </Row>
        <Sub>Charge in won or dollars. The customer&apos;s phone converts to SOL/USDC at the live CoinGecko rate when they pay.</Sub>

        <Card>
          <Row style={{ gap: 8 }}>
            {(['krw', 'usd'] as Fiat[]).map((c) => (
              <Seg key={c} active={currency === c} label={c.toUpperCase()} onPress={() => { setCurrency(c); setAmount(String(PRESETS[c][1])) }} />
            ))}
            <View style={{ width: 12 }} />
            {(['SOL', 'USDC'] as PayAsset[]).map((a) => (
              <Seg key={a} active={asset === a} label={a} onPress={() => setAsset(a)} />
            ))}
          </Row>
          <Label>Amount ({currency.toUpperCase()})</Label>
          <TextInput
            value={amount}
            onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            style={{ color: C.text, fontSize: 34, fontWeight: '900', backgroundColor: C.bg2, borderRadius: R.md, paddingHorizontal: 14, height: 64, borderWidth: 1, borderColor: C.border }}
          />
          <Row style={{ gap: 8 }}>
            {PRESETS[currency].map((p) => (
              <Seg key={p} active={amt === p} label={fmtFiat(p, currency)} onPress={() => setAmount(String(p))} />
            ))}
          </Row>
          <Label>Store label</Label>
          <TextInput
            value={label}
            onChangeText={setLabel}
            placeholder="Shop name"
            placeholderTextColor={C.dim}
            style={{ color: C.text, backgroundColor: C.bg2, borderRadius: R.sm, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: C.border }}
          />
          <Label>Receive to</Label>
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            <Seg active={receiveBy === 'wallet' && !useDemo && !!account} label={account ? `My wallet ${short(account.address.toBase58())}` : 'My wallet (connect)'} onPress={() => { setReceiveBy('wallet'); setUseDemo(false) }} disabled={!account} />
            <Seg active={receiveBy === 'wallet' && (useDemo || !account)} label="Demo merchant" onPress={() => { setReceiveBy('wallet'); setUseDemo(true) }} />
            <Seg active={receiveBy === 'name'} label="My .skr / .sol name" onPress={() => setReceiveBy('name')} />
          </Row>
          {receiveBy === 'name' ? (
            <>
              <TextInput
                value={domain}
                onChangeText={setDomain}
                placeholder="shop.skr"
                placeholderTextColor={C.dim}
                autoCapitalize="none"
                autoCorrect={false}
                style={{ color: C.text, backgroundColor: C.bg2, borderRadius: R.sm, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: C.border }}
              />
              {domain.trim() ? <RecipientLine recipient={named} /> : null}
            </>
          ) : null}
        </Card>

        {req ? (
          <Card style={{ alignItems: 'center' }}>
            <View style={{ padding: 14, backgroundColor: '#fff', borderRadius: R.lg }}>
              <QRCode value={url} size={220} backgroundColor="#ffffff" color="#070B14" />
            </View>
            <Text style={{ color: C.text, fontSize: 28, fontWeight: '900' }}>{fmtFiat(amt, currency)}</Text>
            <Sub>
              ≈ {cryptoPreview ? fmtCrypto(cryptoPreview, asset) : '…'} at live rate · to {to.includes('.') ? to : short(to, 5)}
            </Sub>
            <PoweredByCoinGecko compact />
            <View style={{ alignSelf: 'stretch', gap: 8 }}>
              <Button title={writing ? 'Waiting for tag…' : 'Write NFC tap-to-pay tag'} icon="radio" variant="dark" loading={writing} onPress={writeTag} />
              {nfcMsg ? <Sub style={{ textAlign: 'center' }}>{nfcMsg}</Sub> : null}
              {received ? (
                <View testID="pos-received" style={{ backgroundColor: C.green + '1A', borderColor: C.green, borderWidth: 1, borderRadius: R.md, padding: 12, gap: 6, alignItems: 'center' }}>
                  <Ionicons name="checkmark-circle" size={36} color={C.green} />
                  <Text style={{ color: C.green, fontWeight: '900', fontSize: 18 }}>Payment received</Text>
                  <Text style={{ color: C.sub, fontFamily: 'monospace', fontSize: 11 }}>{short(received, 8)}</Text>
                  <Button title="New order" icon="add" variant="dark" onPress={newOrder} />
                </View>
              ) : (
                <Button
                  testID="pos-watch"
                  title={watching ? 'Waiting for payment… (devnet)' : 'Wait for payment (POS)'}
                  icon={watching ? 'hourglass-outline' : 'notifications-outline'}
                  variant="dark"
                  loading={watching}
                  onPress={() => setWatching(true)}
                />
              )}
              {watching ? <Sub style={{ textAlign: 'center', fontSize: 11 }}>Watching reference {short(reference, 4)} every 3 s. Chime, haptic and a notification when it lands.</Sub> : null}
              <Row style={{ gap: 8 }}>
                <Button title="Copy link" icon="copy" variant="ghost" style={{ flex: 1 }} onPress={() => Clipboard.setStringAsync(url)} />
                <Button title="Pay it here" icon="flash" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/pay', params: requestToParams(req) })} />
              </Row>
            </View>
          </Card>
        ) : null}
        <H2 style={{ fontSize: 13, color: C.dim, textAlign: 'center' }}>dallopay://pay · Solana Devnet</H2>
      </ScrollView>
    </SafeAreaView>
  )
}

function Seg({ active, label, onPress, disabled }: { active: boolean; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? C.green : C.border,
        backgroundColor: active ? C.green + '1F' : C.bg2,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: active ? C.green : C.sub, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </Pressable>
  )
}
