/**
 * CoinGecko API client — every call goes through the DalloPay Cloudflare Worker proxy.
 * The proxy attaches the API key server-side; this file contains no key and never will.
 *
 * Endpoints used (all prefixed with /cg/ on the proxy):
 *  - GET /simple/price                                       fiat <-> SOL / USDC / SKR
 *  - GET /onchain/simple/networks/solana/token_price/{mint}  any SPL token price
 *  - GET /onchain/networks/solana/tokens/{mint}              token market data
 *  - GET /onchain/networks/solana/tokens/{mint}/info         mint/freeze authority, holders, GT score
 *  - GET /onchain/networks/solana/tokens/{mint}/pools        top pools: liquidity, volume, buys/sells
 *  - GET /onchain/networks/solana/tokens/{mint}/top_holders  holder concentration
 */
import { AppConfig } from '@/constants/app-config'

export type Fiat = 'krw' | 'usd'
export type CoinId = 'solana' | 'usd-coin' | 'seeker'

export class ProxyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

async function cg<T>(path: string, params?: Record<string, string>): Promise<T> {
  const qs = params ? `?${new URLSearchParams(params).toString()}` : ''
  const res = await fetch(`${AppConfig.proxyUrl}/cg/${path}${qs}`, { headers: { accept: 'application/json' } })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = body?.error ?? body?.status?.error_message ?? ''
    } catch {}
    throw new ProxyError(`CoinGecko proxy ${res.status}${detail ? `: ${detail}` : ''}`, res.status)
  }
  return (await res.json()) as T
}

export type SimplePrice = Record<string, Record<string, number>>

export function getSimplePrice(ids: CoinId[] | string[], vs: Fiat[] = ['krw', 'usd']) {
  return cg<SimplePrice>('simple/price', {
    ids: ids.join(','),
    vs_currencies: vs.join(','),
    include_24hr_change: 'true',
    include_last_updated_at: 'true',
  })
}

export type OnchainTokenPrice = { data: { attributes: { token_prices: Record<string, string> } } }

export async function getOnchainTokenPriceUsd(mint: string): Promise<number | null> {
  const r = await cg<OnchainTokenPrice>(`onchain/simple/networks/solana/token_price/${mint}`)
  const v = r?.data?.attributes?.token_prices?.[mint] ?? Object.values(r?.data?.attributes?.token_prices ?? {})[0]
  return v ? Number(v) : null
}

export type TokenInfo = {
  address: string
  name: string
  symbol: string
  decimals?: number
  image_url?: string | null
  coingecko_coin_id?: string | null
  gt_score?: number | null
  gt_verified?: boolean
  holders?: {
    count?: number
    distribution_percentage?: Record<string, string>
  }
  mint_authority?: string | boolean | null
  freeze_authority?: string | boolean | null
  is_honeypot?: string | boolean | null
  developer_holding_percentage?: string | null
  websites?: string[]
  twitter_handle?: string | null
}

export function getTokenInfo(mint: string) {
  return cg<{ data: { attributes: TokenInfo } }>(`onchain/networks/solana/tokens/${mint}/info`).then(
    (r) => r.data.attributes,
  )
}

export type TokenMarket = {
  name: string
  symbol: string
  decimals: number
  price_usd: string | null
  fdv_usd: string | null
  market_cap_usd: string | null
  total_reserve_in_usd: string | null
  volume_usd?: { h24?: string }
}

export function getTokenMarket(mint: string) {
  return cg<{ data: { attributes: TokenMarket } }>(`onchain/networks/solana/tokens/${mint}`).then(
    (r) => r.data.attributes,
  )
}

type Window = { buys: number; sells: number; buyers: number; sellers: number }
export type Pool = {
  address: string
  name: string
  dex: string
  reserveUsd: number
  volume24hUsd: number
  priceChange1h: number
  priceChange24h: number
  tx1h?: Window
  tx24h?: Window
}

export async function getTopPools(mint: string): Promise<Pool[]> {
  const r = await cg<{ data: any[] }>(`onchain/networks/solana/tokens/${mint}/pools`, { page: '1' })
  return (r.data ?? []).map((p) => {
    const a = p.attributes ?? {}
    return {
      address: a.address,
      name: a.name,
      dex: String(p.relationships?.dex?.data?.id ?? '').replace(/[-_]/g, ' '),
      reserveUsd: Number(a.reserve_in_usd ?? 0),
      volume24hUsd: Number(a.volume_usd?.h24 ?? 0),
      priceChange1h: Number(a.price_change_percentage?.h1 ?? 0),
      priceChange24h: Number(a.price_change_percentage?.h24 ?? 0),
      tx1h: a.transactions?.h1,
      tx24h: a.transactions?.h24,
    }
  })
}

export type Holder = { rank?: number; address: string; label?: string | null; percentage: number }

export async function getTopHolders(mint: string): Promise<Holder[] | null> {
  try {
    const r = await cg<any>(`onchain/networks/solana/tokens/${mint}/top_holders`, { holders: '10' })
    const list = r?.data?.attributes?.holders ?? []
    return list.map((h: any) => ({
      rank: h.rank,
      address: h.address,
      label: h.label,
      percentage: Number(h.percentage ?? 0),
    }))
  } catch (e) {
    // top_holders is a paid-tier endpoint; degrade gracefully to /info distribution
    if (e instanceof ProxyError) return null
    throw e
  }
}

export async function getProxyHealth() {
  const res = await fetch(`${AppConfig.proxyUrl}/health`)
  return (await res.json()) as {
    ok: boolean
    coingecko: { keyConfigured: boolean; ok: boolean; status?: number; plan?: string }
    seekerVerifier?: { mainnetRpc: string; rpcCount?: number }
    circuitBreaker?: { minScore: number; failClosed: boolean; agent: string }
    latencyMs: number
  }
}
