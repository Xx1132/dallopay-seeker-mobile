import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import * as Clipboard from 'expo-clipboard'
import { Button, Card, Chip, H1, Label, PoweredByCoinGecko, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { RecipientLine } from '@/components/recipient-line'
import { recipientAddress, useRecipient } from '@/hooks/use-recipient'
import { usePrices, assetCoinId } from '@/hooks/use-prices'
import { requestToParams, type PayAsset } from '@/lib/payment-request'
import { fmtCrypto, fmtFiat } from '@/lib/format'
import type { Fiat } from '@/lib/coingecko'

const EXAMPLES = ['lorena.skr', 'toly.sol']

/** Send to an address or a name: `name.skr` (AllDomains) or `name.sol` (SNS), resolved on mainnet. */
/**
 * A new dallopay:// link or NFC tap that arrives while this screen is open only changes the route's params,
 * so the screen is remounted per request: amount, token and the order's reference never carry over
 * from the previous request.
 */
export default function SendScreenRoute() {
  const params = useLocalSearchParams<Record<string, string>>()
  return <SendScreen key={new URLSearchParams(params as Record<string, string>).toString()} />
}

function SendScreen() {
  const router = useRouter()
  const params = useLocalSearchParams<{ to?: string }>()
  const [to, setTo] = useState(params.to ?? '')
  const [currency, setCurrency] = useState<Fiat>('krw')
  const [amount, setAmount] = useState('10000')
  const [asset, setAsset] = useState<PayAsset>('SOL')
  const recipient = useRecipient(to)
  const address = recipientAddress(recipient)
  const prices = usePrices()
  const amt = Number(amount)
  const price = prices.data?.[assetCoinId(asset)]?.[currency]
  const name = recipient.state === 'resolved' ? recipient.name : undefined

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={28} color={C.text} />
          </Pressable>
          <Chip text=".skr · .sol names" icon="at" color={C.green} />
        </Row>
        <H1>Send</H1>
        <Sub>
          Pay a person or shop by Solana address or by name. Names are resolved on Solana mainnet; you always see the
          address before you sign.
        </Sub>

        <Card>
          <Label>Recipient</Label>
          <Row style={{ gap: 8 }}>
            <TextInput
              testID="send-to"
              value={to}
              onChangeText={setTo}
              placeholder="name.skr, name.sol or address"
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                flex: 1,
                height: 48,
                borderRadius: R.sm,
                backgroundColor: C.bg2,
                color: C.text,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: C.border,
                fontSize: 15,
              }}
            />
            <Button
              title=""
              icon="clipboard"
              variant="dark"
              style={{ width: 48, height: 48, paddingHorizontal: 0 }}
              onPress={async () => setTo((await Clipboard.getStringAsync()).trim())}
            />
          </Row>
          {to.trim() ? <RecipientLine recipient={recipient} long /> : null}
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {EXAMPLES.map((e) => (
              <Pressable
                key={e}
                onPress={() => setTo(e)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: C.border,
                  backgroundColor: C.bg2,
                }}
              >
                <Text style={{ color: C.sub, fontSize: 12, fontWeight: '700' }}>{e}</Text>
              </Pressable>
            ))}
          </Row>
        </Card>

        <Card>
          <Row style={{ gap: 8 }}>
            {(['krw', 'usd'] as Fiat[]).map((c) => (
              <Seg
                key={c}
                on={currency === c}
                label={c.toUpperCase()}
                onPress={() => {
                  setCurrency(c)
                  setAmount(c === 'krw' ? '10000' : '8')
                }}
              />
            ))}
            <View style={{ width: 12 }} />
            {(['SOL', 'USDC'] as PayAsset[]).map((a) => (
              <Seg key={a} on={asset === a} label={a} onPress={() => setAsset(a)} />
            ))}
          </Row>
          <Label>Amount ({currency.toUpperCase()})</Label>
          <TextInput
            testID="send-amount"
            value={amount}
            onChangeText={(t) => setAmount(t.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            style={{
              color: C.text,
              fontSize: 30,
              fontWeight: '900',
              backgroundColor: C.bg2,
              borderRadius: R.md,
              paddingHorizontal: 14,
              height: 58,
              borderWidth: 1,
              borderColor: C.border,
            }}
          />
          <Sub>{amt > 0 && price ? `≈ ${fmtCrypto(amt / price, asset)} at the live rate` : '…'}</Sub>
          <PoweredByCoinGecko compact />
        </Card>

        <Button
          testID="send-review"
          title={
            address
              ? `Review ${amt > 0 ? fmtFiat(amt, currency) : ''} to ${name ?? 'address'}`
              : recipient.state === 'resolving'
                ? 'Resolving…'
                : 'Enter a recipient'
          }
          icon="arrow-forward"
          disabled={!address || !(amt > 0)}
          onPress={() =>
            router.push({
              pathname: '/pay',
              params: requestToParams({
                to: name ?? address!,
                amount: amt,
                currency,
                asset,
                label: name,
                memo: `DLP-SEND-${Date.now().toString(36).slice(-5).toUpperCase()}`,
              }),
            })
          }
        />
        <Sub style={{ textAlign: 'center', fontSize: 11 }}>
          Solana Devnet payment · the name is resolved again on the checkout screen before signing
        </Sub>
      </ScrollView>
    </SafeAreaView>
  )
}

function Seg({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? C.green : C.border,
        backgroundColor: on ? C.green + '1F' : C.bg2,
      }}
    >
      <Text style={{ color: on ? C.green : C.sub, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </Pressable>
  )
}
