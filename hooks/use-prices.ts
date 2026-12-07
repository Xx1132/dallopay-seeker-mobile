import { useQuery } from '@tanstack/react-query'
import { getSimplePrice } from '@/lib/coingecko'

/** Live SOL / USDC / SKR prices in KRW & USD via the proxy (CoinGecko Simple Price). */
export function usePrices() {
  return useQuery({
    queryKey: ['simple-price'],
    queryFn: () => getSimplePrice(['solana', 'usd-coin', 'seeker'], ['krw', 'usd']),
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: 1,
  })
}

export function assetCoinId(asset: 'SOL' | 'USDC') {
  return asset === 'SOL' ? 'solana' : 'usd-coin'
}
