import { Platform } from 'react-native'
import { useMutation } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { AppConfig } from '@/constants/app-config'
import { readSgtMints } from '@/lib/sgt'
import { saveVipPass, useRefreshVip } from '@/lib/vip'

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
  /** where the SGT was read: the Worker's mainnet RPC or this phone (signature always verified by the Worker) */
  source?: 'server' | 'device'
  rpc?: string
}

/**
 * Seeker Genesis Token check, done the way the official skill prescribes:
 * 1. server issues the full SIWS payload  2. wallet signs it via MWA signIn
 * 3. server verifies the signature against the address and reads the wallet's SGT mints on mainnet.
 */
export function useSeekerVerify() {
  const { signIn, account } = useMobileWallet()
  const refreshVip = useRefreshVip()
  return useMutation({
    onSuccess: () => refreshVip(),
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
      let result: SeekerVerifyResult
      if (res.status === 503 && body?.verified) {
        // The Worker verified the SIWS signature but its mainnet RPC was throttled (public nodes block
        // datacenter IPs). Read the SGT from this phone instead; the signature check stays server-side.
        try {
          const read = await readSgtMints(address!)
          result = { verified: true, isSeekerOwner: read.mints.length > 0, sgtMints: read.mints, address: address!, source: 'device', rpc: read.rpc }
        } catch {
          return { verified: true, isSeekerOwner: false, sgtMints: [], address: address!, rpcUnavailable: true }
        }
      } else {
        if (!res.ok) throw new Error(body?.error ?? `verify failed (${res.status})`)
        result = { ...body, source: 'server' }
      }
      await saveVipPass({
        address: result.address,
        isSeekerOwner: result.isSeekerOwner,
        sgtMints: result.sgtMints,
        source: result.source ?? 'server',
        rpc: result.rpc,
        verifiedAt: Date.now(),
      })
      return result
    },
  })
}
