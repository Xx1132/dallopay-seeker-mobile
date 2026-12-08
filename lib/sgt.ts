/**
 * Seeker Genesis Token (SGT) lookup on Solana MAINNET.
 *
 * Same rule as the official @solana-mobile/skr-genesis-token package: a Token-2022 account holding 1
 * token whose mint has a TokenGroupMember extension AND a MetadataPointer extension that both point
 * at the SGT collection group mint (GT22s8...).
 *
 * Used on-device only as the fallback when the Worker has already verified the SIWS signature but its
 * own mainnet RPC is throttled (public nodes block datacenter IPs; a phone's network is not blocked).
 */
export const SGT_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const MAINNET_RPCS = ['https://api.mainnet-beta.solana.com', 'https://api.mainnet.solana.com']

type Ext = { extension: string; state?: Record<string, unknown> }

async function rpc<T>(method: string, params: unknown[]): Promise<{ result: T; host: string }> {
  let last: unknown
  for (const url of MAINNET_RPCS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      const j = await res.json()
      if (res.ok && !j.error) return { result: j.result as T, host: new URL(url).host }
      last = new Error(`${new URL(url).host}: ${j?.error?.message ?? res.status}`)
    } catch (e) {
      last = e
    }
  }
  throw last instanceof Error ? last : new Error('mainnet rpc unavailable')
}

export async function readSgtMints(owner: string): Promise<{ mints: string[]; rpc: string }> {
  const accounts = await rpc<{ value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } } }[] }>(
    'getTokenAccountsByOwner',
    [owner, { programId: TOKEN_2022 }, { encoding: 'jsonParsed', commitment: 'confirmed' }],
  )
  const candidates = accounts.result.value
    .map((a) => a.account.data.parsed.info)
    .filter((i) => i.tokenAmount.amount === '1' && i.tokenAmount.decimals === 0)
    .map((i) => i.mint)
  const mints: string[] = []
  for (let i = 0; i < candidates.length; i += 100) {
    const batch = candidates.slice(i, i + 100)
    const infos = await rpc<{ value: ({ data: { parsed?: { info?: { extensions?: Ext[] } } } } | null)[] }>('getMultipleAccounts', [
      batch,
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    ])
    infos.result.value.forEach((acc, j) => {
      const ext = acc?.data?.parsed?.info?.extensions ?? []
      const member = ext.find((e) => e.extension === 'tokenGroupMember')?.state
      const pointer = ext.find((e) => e.extension === 'metadataPointer')?.state
      if (member?.group === SGT_GROUP && pointer?.metadataAddress === SGT_GROUP) mints.push(batch[j])
    })
  }
  return { mints, rpc: accounts.host }
}
