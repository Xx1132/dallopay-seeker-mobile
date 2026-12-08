import { PublicKey } from '@solana/web3.js'

/**
 * Reads the saved wallet authorization back with every key a PublicKey.
 *
 * @wallet-ui/react-native-web3js saves the authorization as JSON and, on the next start,
 * revives only `publicKey`. Its account also carries `address` (a PublicKey), which comes
 * back as a base58 string, so `account.address.toBase58()` threw "undefined is not a function"
 * on every cold start after a wallet had connected once (seen on the v1.3.0 emulator run when
 * an NFC payment link launched the app).
 */
export function walletReviver(key: string, value: unknown): unknown {
  if ((key === 'publicKey' || key === 'address') && typeof value === 'string') {
    try {
      return new PublicKey(value)
    } catch {
      return value
    }
  }
  return value
}

export function readWalletAuthorization(saved: string | null): unknown {
  if (!saved) return undefined
  try {
    return JSON.parse(saved, walletReviver)
  } catch {
    return undefined
  }
}
