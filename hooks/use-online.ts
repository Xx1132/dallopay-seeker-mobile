import { useNetworkState } from 'expo-network'

/** true / false once the phone knows, null while it does not. Offline = no connection or no internet. */
export function useOnline(): boolean | null {
  const s = useNetworkState()
  if (s.isConnected === undefined) return null
  return !!s.isConnected && s.isInternetReachable !== false
}
