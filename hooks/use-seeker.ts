import { Platform } from 'react-native'
import { useMutation } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { AppConfig } from '@/constants/app-config'

/** Seeker hardware detection (UI hint only — entitlement is decided server-side via the SGT check). */
export function isSeekerDevice(): boolean {
  if (Platform.OS !== 'android') return false
  const c = Platform.constants as unknown as { Model?: string; Brand?: string; Manufacturer?: string }
  const s = `${c.Model ?? ''} ${c.Brand ?? ''} ${c.Manufacturer ?? ''}`.toLowerCase()
  return s.includes('seeker') || s.includes('solanamobile') || s.includes('solana mobile')
}

export type SeekerVerifyResult = {
  verified: boolean
  isSeekerOwner: boolean
  sgtMints: string[]
  address: string
  rpcUnavailable?: boolean
}

/**
 * Seeker Genesis Token check, done the way the official skill prescribes:
 * 1. server issues the full SIWS payload  2. wallet signs it via MWA signIn
 * 3. server verifies the signature against the address and reads the wallet's SGT mints on mainnet.
 */
export function useSeekerVerify() {
  const { signIn, account } = useMobileWallet()
  return useMutation({
    mutationFn: async (): Promise<SeekerVerifyResult> => {
      const issued = await fetch(`${AppConfig.proxyUrl}/seeker/nonce`, { method: 'POST' }).then((r) => r.json())
      const output = await signIn({ ...issued.payload, address: account?.address.toBase58() })
      const address = (output.account?.address ?? account?.address)?.toBase58()
      const res = await fetch(`${AppConfig.proxyUrl}/seeker/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          payload: issued.payload,
          ticket: issued.ticket,
          address,
          signature: Array.from(output.signature),
          signedMessage: Array.from(output.signedMessage),
        }),
      })
      const body = await res.json()
      if (res.status === 503 && body?.verified) {
        return { verified: true, isSeekerOwner: false, sgtMints: [], address: address!, rpcUnavailable: true }
      }
      if (!res.ok) throw new Error(body?.error ?? `verify failed (${res.status})`)
      return body
    },
  })
}
