import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useFocusEffect, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { posFeedback } from '@/lib/feedback'
import * as Clipboard from 'expo-clipboard'
import { Button, Card, Chip, H1, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'
import { DEMO_MERCHANT } from '@/constants/app-config'
import { buildPaymentUrl, parseScanned, requestToParams } from '@/lib/payment-request'
import { cancelNfc, nfcStatus, readNfcPayload } from '@/lib/nfc'

const DEMO_URL = buildPaymentUrl({
  to: DEMO_MERCHANT,
  amount: 4500,
  currency: 'krw',
  asset: 'SOL',
  label: 'Seoul Coffee · Americano',
  memo: 'DLP-ORDER-1042',
})

export default function ScanScreen() {
  const router = useRouter()
  const [perm, requestPerm] = useCameraPermissions()
  const [focused, setFocused] = useState(false)
  const [manual, setManual] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [nfc, setNfc] = useState<'idle' | 'waiting'>('idle')
  const [nfcState, setNfcState] = useState<'ready' | 'disabled' | 'unsupported' | null>(null)
  const lock = useRef(false)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      lock.current = false
      return () => {
        setFocused(false)
        cancelNfc()
        setNfc('idle')
      }
    }, []),
  )
  useEffect(() => {
    nfcStatus().then(setNfcState)
  }, [])

  function handle(raw: string) {
    if (lock.current) return
    const r = parseScanned(raw)
    if (r.kind === 'invalid') {
      setMsg(r.reason)
      return
    }
    lock.current = true
    posFeedback('scan')
    setMsg(null)
    if (r.kind === 'payment') router.push({ pathname: '/pay', params: requestToParams(r.request) })
    else if (r.kind === 'recipient') router.push({ pathname: '/send', params: { to: r.name } })
    else router.push({ pathname: '/check', params: { mint: r.mint } })
    setTimeout(() => (lock.current = false), 1500)
  }

  async function tapNfc() {
    setMsg(null)
    setNfc('waiting')
    try {
      const payload = await readNfcPayload()
      handle(payload)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'NFC read cancelled')
    } finally {
      setNfc('idle')
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ padding: 16, gap: 12, flex: 1 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <H1>Scan & Pay</H1>
          <Chip text="Camera · NFC" icon="phone-portrait" color={C.green} />
        </Row>
        <Sub>Scan a DalloPay merchant QR (priced in KRW/USD), a Solana Pay QR, a .skr / .sol name, or any token address to safety-check it.</Sub>

        <View style={styles.cameraWrap}>
          {perm?.granted && focused ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => handle(data)}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 }]}>
              <Ionicons name="camera" size={40} color={C.sub} />
              <Sub style={{ textAlign: 'center' }}>Camera access is needed to scan merchant QR codes.</Sub>
              <Button title="Allow camera" icon="camera" onPress={() => requestPerm()} />
            </View>
          )}
          <View pointerEvents="none" style={styles.frame}>
            {['tl', 'tr', 'bl', 'br'].map((k) => (
              <View key={k} style={[styles.corner, styles[k as 'tl']]} />
            ))}
          </View>
          {nfc === 'waiting' ? (
            <View style={styles.nfcOverlay}>
              <Ionicons name="radio" size={56} color={C.green} />
              <Text style={{ color: C.text, fontWeight: '900', fontSize: 18 }}>Hold near the DalloPay tag</Text>
              <Button title="Cancel" variant="ghost" onPress={() => cancelNfc()} />
            </View>
          ) : null}
        </View>

        {msg ? (
          <Row style={{ gap: 6 }}>
            <Ionicons name="alert-circle" size={16} color={C.amber} />
            <Text style={{ color: C.amber, flex: 1 }}>{msg}</Text>
          </Row>
        ) : null}

        <Row style={{ gap: 10 }}>
          <Button
            title={nfcState === 'unsupported' ? 'NFC n/a' : nfcState === 'disabled' ? 'Enable NFC' : 'Tap to Pay (NFC)'}
            icon="radio"
            variant="dark"
            style={{ flex: 1 }}
            disabled={nfcState === 'unsupported'}
            onPress={tapNfc}
          />
          <Button title="Demo ₩4,500" icon="cafe" variant="dark" style={{ flex: 1 }} onPress={() => handle(DEMO_URL)} testID="demo-request" />
        </Row>

        <Card style={{ padding: 10, gap: 8 }}>
          <Row style={{ gap: 8 }}>
            <TextInput
              value={manual}
              onChangeText={setManual}
              placeholder="dallopay:// link, name.skr, or token address"
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Button
              title=""
              icon="clipboard"
              variant="dark"
              style={{ width: 48, height: 44, paddingHorizontal: 0 }}
              onPress={async () => setManual(await Clipboard.getStringAsync())}
            />
          </Row>
          <Button title="Open" icon="arrow-forward" onPress={() => handle(manual)} disabled={!manual.trim()} />
        </Card>
      </View>
    </SafeAreaView>
  )
}

const L = 34
const styles = StyleSheet.create({
  cameraWrap: {
    flex: 1,
    minHeight: 260,
    borderRadius: R.xl,
    overflow: 'hidden',
    backgroundColor: '#05080F',
    borderWidth: 1,
    borderColor: C.border,
  },
  frame: { position: 'absolute', top: '15%', left: '15%', right: '15%', bottom: '15%' },
  corner: { position: 'absolute', width: L, height: L, borderColor: C.green },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 },
  nfcOverlay: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#070B14EE',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: R.sm,
    backgroundColor: C.bg2,
    color: C.text,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
})
