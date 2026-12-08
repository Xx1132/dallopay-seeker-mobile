// TEMPORARY (2026-12-08 demo recording, not committed): the web preview cannot reach the Android Mobile Wallet
// Adapter, so for the web build only this stands in for it with a throwaway devnet test key that the recording
// script injects as window.__DEMO_WALLET_SECRET. Every transaction it signs is sent to Solana devnet for real.
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { Connection, Keypair, VersionedTransaction } from '@solana/web3.js'
export * from '@wallet-ui/react-native-web3js'

const Ctx = createContext(null)
export function MobileWalletProvider({ children, chain, endpoint }) {
  const connection = useMemo(() => new Connection(endpoint, 'confirmed'), [endpoint])
  const kp = useMemo(() => (typeof window !== 'undefined' && window.__DEMO_WALLET_SECRET ? Keypair.fromSecretKey(Uint8Array.from(window.__DEMO_WALLET_SECRET)) : null), [])
  const [on, setOn] = useState(false)
  const acct = kp ? { address: kp.publicKey, publicKey: kp.publicKey, label: 'Devnet test key (web preview)' } : null
  const connect = useCallback(async () => { if (!kp) throw new Error('No wallet in the web preview'); setOn(true); return acct }, [kp]) // eslint-disable-line
  const disconnect = useCallback(async () => setOn(false), [])
  const signAndSendTransactions = useCallback(async (tx, minContextSlot) => {
    if (tx instanceof VersionedTransaction) tx.sign([kp]); else tx.partialSign(kp)
    return connection.sendRawTransaction(tx.serialize(), { minContextSlot })
  }, [connection, kp])
  const unsupported = async () => { throw new Error('Not available in the web preview') }
  const value = { account: on ? acct : null, chain, connection, connect, disconnect, signAndSendTransactions, signMessages: unsupported, signIn: unsupported }
  return React.createElement(Ctx.Provider, { value }, children)
}
export function useMobileWallet() { return useContext(Ctx) }
