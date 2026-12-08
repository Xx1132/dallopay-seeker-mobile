import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { NetworkProvider } from '@/features/network/network-provider'
import { MobileWalletProvider } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'

import { AppConfig } from '@/constants/app-config'
import { readWalletAuthorization } from '@/lib/wallet-revive'

const identity = { name: AppConfig.name, uri: AppConfig.uri, icon: AppConfig.icon }
type WalletCache = NonNullable<Parameters<typeof MobileWalletProvider>[0]['cache']>
type Saved = Awaited<ReturnType<WalletCache['get']>>
// The library's own cache revives only `publicKey`; this one also revives `address`
// (same storage key, so a wallet connected by an earlier build is kept).
const STORAGE_KEY = 'authorization-cache'
const walletCache: WalletCache = {
  clear: () => AsyncStorage.removeItem(STORAGE_KEY),
  get: async () => readWalletAuthorization(await AsyncStorage.getItem(STORAGE_KEY)) as Saved,
  set: (value) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value)),
}
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider>
        <SolanaNetworkProvider>{children}</SolanaNetworkProvider>
      </NetworkProvider>
    </QueryClientProvider>
  )
}

// We have this SolanaNetworkProvider because of the network switching logic.
// If you only connect to a single network, use MobileWalletProvider directly.
function SolanaNetworkProvider({ children }: PropsWithChildren) {
  const { selectedNetwork } = useNetwork()
  return (
    <MobileWalletProvider cache={walletCache} chain={selectedNetwork.id} endpoint={selectedNetwork.url} identity={identity}>
      {children}
    </MobileWalletProvider>
  )
}
