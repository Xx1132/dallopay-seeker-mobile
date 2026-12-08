/**
 * SGT VIP tier. A wallet becomes VIP only after:
 *   1. the Worker verified its Sign-In-With-Solana signature (proves the user controls the address), and
 *   2. a mainnet read found a Seeker Genesis Token in that address (Worker RPC, or the device fallback).
 * The pass is bound to that address and expires after 24 h. VIP = 0% DalloPay fee + priority settlement.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'

export type VipPass = {
  address: string
  isSeekerOwner: boolean
  sgtMints: string[]
  /** where the SGT was read: the Worker's mainnet RPC, or this phone (signature still verified by the Worker) */
  source: 'server' | 'device'
  rpc?: string
  verifiedAt: number
}

const KEY = 'dallopay.vip-pass.v1'
const TTL_MS = 24 * 60 * 60 * 1000

export async function saveVipPass(pass: VipPass) {
  await AsyncStorage.setItem(KEY, JSON.stringify(pass))
}

export async function loadVipPass(address?: string | null): Promise<VipPass | null> {
  if (!address) return null
  try {
    const raw = await AsyncStorage.getItem(KEY)
    const p = raw ? (JSON.parse(raw) as VipPass) : null
    if (!p || p.address !== address || Date.now() - p.verifiedAt > TTL_MS) return null
    return p
  } catch {
    return null
  }
}

export function useVipPass(address?: string | null) {
  return useQuery({ queryKey: ['vip-pass', address], queryFn: () => loadVipPass(address), staleTime: 10_000 })
}

export function useRefreshVip() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['vip-pass'] })
}

export const isVip = (p: VipPass | null | undefined) => !!p?.isSeekerOwner
