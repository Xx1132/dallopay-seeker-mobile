import { useQuery } from '@tanstack/react-query'
import { isPublicKey, isDomainName } from '@/lib/payment-request'
import { resolveDomain, Resolved } from '@/lib/domains'

export type Recipient =
  | { state: 'address'; address: string }
  | { state: 'resolving'; name: string }
  | { state: 'resolved'; name: string; address: string; resolved: Resolved }
  | { state: 'failed'; name: string; error: Error }
  | { state: 'invalid' }

/**
 * Who actually gets paid. A base58 address is used as is; a `.skr` / `.sol` name is resolved on Solana
 * mainnet (AllDomains / SNS) and cached for 5 minutes. Anything else is invalid, and the caller must
 * not build a transaction for it.
 */
export function useRecipient(to: string | undefined): Recipient {
  const value = (to ?? '').trim()
  const domain = isDomainName(value)
  const q = useQuery({
    queryKey: ['resolve-domain', value.toLowerCase()],
    enabled: domain,
    queryFn: () => resolveDomain(value),
    staleTime: 5 * 60_000,
    retry: 1,
  })
  if (!value) return { state: 'invalid' }
  if (!domain) return isPublicKey(value) ? { state: 'address', address: value } : { state: 'invalid' }
  if (q.data) return { state: 'resolved', name: q.data.name, address: q.data.address, resolved: q.data }
  if (q.error) return { state: 'failed', name: value.toLowerCase(), error: q.error as Error }
  return { state: 'resolving', name: value.toLowerCase() }
}

export function recipientAddress(r: Recipient): string | null {
  return r.state === 'address' || r.state === 'resolved' ? r.address : null
}
