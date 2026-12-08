/**
 * Mobile Wallet Adapter errors, explained. Every connect / sign / pay call in the app catches its
 * error and shows this instead of a raw MWA code, so a phone without a wallet, the emulator's fake
 * wallet, a cancelled approval or a timeout all end in a clear next step, never a crash.
 */
import { Linking, Platform, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Button, Row, Sub } from '@/components/ui'
import { C, R } from '@/constants/theme'

export type WalletErrorKind = 'no_wallet' | 'cancelled' | 'declined' | 'timeout' | 'session' | 'unsupported' | 'other'

export function describeWalletError(e: unknown): { kind: WalletErrorKind; title: string; detail: string } {
  const err = e as { code?: string | number; message?: string; name?: string } | null
  const code = err?.code
  const msg = String(err?.message ?? e ?? '')
  if (err?.name === 'BiometricError' || err?.name === 'AppError')
    return { kind: 'other', title: 'Payment stopped', detail: msg }
  if (code === 'ERROR_WALLET_NOT_FOUND' || /no installed wallet/i.test(msg)) {
    return {
      kind: 'no_wallet',
      title: 'No Solana wallet on this phone',
      detail:
        'DalloPay signs through Mobile Wallet Adapter. Install a wallet that supports it (Seeker Wallet, Phantom or Solflare), or on an emulator the MWA fake wallet, then tap Try again. Nothing was signed.',
    }
  }
  if (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    /cancel/i.test(msg) ||
    code === -1 ||
    /authorization request (failed|declined)/i.test(msg)
  ) {
    return {
      kind: 'cancelled',
      title: 'Wallet approval was cancelled',
      detail: 'You closed the wallet or declined the connection. Nothing was signed; tap Try again when ready.',
    }
  }
  if (code === -3 || code === -4 || /not signed|not submitted|declined/i.test(msg)) {
    return {
      kind: 'declined',
      title: 'The wallet did not sign',
      detail:
        'The wallet declined the transaction, so nothing was sent. Check the amount and approve it in the wallet.',
    }
  }
  if (code === 'ERROR_SESSION_TIMEOUT' || /timed? ?out/i.test(msg)) {
    return {
      kind: 'timeout',
      title: 'The wallet did not answer in time',
      detail: 'Open your wallet app once so it is ready, come back and tap Try again. Nothing was signed.',
    }
  }
  if (
    code === 'ERROR_SESSION_CLOSED' ||
    code === 'ERROR_ILLEGAL_TRANSPORT_STATE' ||
    /session (closed|ended)/i.test(msg)
  ) {
    return {
      kind: 'session',
      title: 'The wallet session closed',
      detail: 'The wallet app closed the connection before finishing. Tap Try again to open a new session.',
    }
  }
  if (/only compatible with React Native Android|doesn't seem to be linked/i.test(msg)) {
    return {
      kind: 'unsupported',
      title: 'Mobile Wallet Adapter needs Android',
      detail: 'Signing works in the Android app (APK). This preview cannot open a wallet.',
    }
  }
  return { kind: 'other', title: 'Something went wrong', detail: msg || 'Unknown error' }
}

/**
 * Is any Mobile Wallet Adapter wallet installed? Uses the MWA association scheme, which the manifest
 * declares under <queries> (plugins/with-mwa-queries.js). null = cannot tell (not Android).
 */
export async function mwaWalletInstalled(): Promise<boolean | null> {
  if (Platform.OS !== 'android') return null
  return Linking.canOpenURL('solana-wallet:/v1/associate/local?association=probe&port=49152').catch(() => null)
}

const WALLETS = [
  { name: 'Phantom', pkg: 'app.phantom' },
  { name: 'Solflare', pkg: 'com.solflare.mobile' },
]

export function WalletHelp({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null
  const d = describeWalletError(error)
  const color = d.kind === 'cancelled' ? C.amber : d.kind === 'other' ? C.red : C.blue
  return (
    <View
      testID="wallet-help"
      style={{
        borderRadius: R.md,
        borderWidth: 1,
        borderColor: color + '66',
        backgroundColor: color + '14',
        padding: 14,
        gap: 8,
      }}
    >
      <Row style={{ gap: 8 }}>
        <Ionicons
          name={
            d.kind === 'no_wallet'
              ? 'wallet-outline'
              : d.kind === 'cancelled'
                ? 'close-circle-outline'
                : 'information-circle-outline'
          }
          size={20}
          color={color}
        />
        <Text style={{ color: C.text, fontWeight: '800', flex: 1 }}>{d.title}</Text>
      </Row>
      <Sub style={{ fontSize: 12 }}>{d.detail}</Sub>
      {d.kind === 'no_wallet' ? (
        <>
          <Row style={{ gap: 8 }}>
            {WALLETS.map((w) => (
              <Button
                key={w.pkg}
                title={`Get ${w.name}`}
                icon="download-outline"
                variant="dark"
                style={{ flex: 1, height: 44 }}
                onPress={() =>
                  Linking.openURL(`market://details?id=${w.pkg}`).catch(() =>
                    Linking.openURL(`https://play.google.com/store/apps/details?id=${w.pkg}`),
                  )
                }
              />
            ))}
          </Row>
          <Text style={{ color: C.dim, fontSize: 11, fontFamily: 'monospace' }}>
            {'Emulator: npx solana-mobile@latest device install fakewallet'}
          </Text>
        </>
      ) : null}
      {onRetry && d.kind !== 'unsupported' ? (
        <Button title="Try again" icon="refresh" variant="dark" style={{ height: 44 }} onPress={onRetry} />
      ) : null}
    </View>
  )
}
