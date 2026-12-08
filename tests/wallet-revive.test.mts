// A connected wallet must survive a cold start: the saved authorization comes back
// with `address` as a PublicKey, not the base58 string JSON leaves behind.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PublicKey } from '@solana/web3.js'
import { readWalletAuthorization, walletReviver } from '../lib/wallet-revive.ts'

const key = new PublicKey('CFqKzghDTLaL6gnBtAyA5pDg6hLKtsVG4pTg9gkLNLR4')
// the shape @wallet-ui/react-native-web3js saves (getAccountFromAuthorizedAccount)
const account = {
  address: key,
  addressBase64: Buffer.from(key.toBytes()).toString('base64'),
  label: 'CFqKzghD..kLNLR4',
  publicKey: key,
}
const saved = JSON.stringify({ accounts: [account], authToken: 'token', selectedAccount: account })

test('the library reviver alone leaves address as a string (the v1.3.0 cold-start crash)', () => {
  const onlyPublicKey = (k: string, v: unknown) => (k === 'publicKey' ? new PublicKey(v as string) : v)
  const back = JSON.parse(saved, onlyPublicKey)
  assert.equal(typeof back.selectedAccount.address, 'string')
  assert.equal(typeof back.selectedAccount.address.toBase58, 'undefined')
})

test('address and publicKey come back as PublicKeys', () => {
  const back = readWalletAuthorization(saved) as { accounts: (typeof account)[]; selectedAccount: typeof account; authToken: string }
  assert.equal(back.selectedAccount.address.toBase58(), key.toBase58())
  assert.equal(back.selectedAccount.publicKey.toBase58(), key.toBase58())
  assert.equal(back.accounts[0].address.toBase58(), key.toBase58())
  assert.equal(back.selectedAccount.addressBase64, account.addressBase64)
  assert.equal(back.authToken, 'token')
})

test('nothing saved, or unreadable data, reads as no authorization', () => {
  assert.equal(readWalletAuthorization(null), undefined)
  assert.equal(readWalletAuthorization('{not json'), undefined)
  assert.equal(walletReviver('address', 'not-a-key'), 'not-a-key')
})
