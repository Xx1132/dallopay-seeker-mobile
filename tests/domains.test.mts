// node --experimental-strip-types --test tests/   (LIVE=1 also resolves names on Solana mainnet)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  domainAccounts,
  isDomain,
  originAccount,
  parseNameRecord,
  recordValid,
  resolveDomain,
  snsAccounts,
} from '../lib/domains.ts'
import { parseScanned } from '../lib/payment-request.ts'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/domains-mainnet.json', import.meta.url), 'utf8'))

/** a mainnet RPC that only knows the accounts captured in the fixture (2026-12-08) */
const fixtureRpc = async <T,>(method: string, params: unknown[]) => {
  if (method === 'getMultipleAccounts') {
    const keys = params[0] as string[]
    return { result: { value: keys.map((k) => fixture.accounts[k] ?? null) } as T, host: 'fixture' }
  }
  if (method === 'getAccountInfo')
    return { result: { value: fixture.accounts[params[0] as string] ?? null } as T, host: 'fixture' }
  throw new Error(`fixture rpc: ${method}`)
}

test('origin account is the AllDomains root (tldparser constant)', () => {
  assert.equal(originAccount().toBase58(), '3mX9b4AZaQehNoQGfckVcmgmA6bkBoFcbLj9RMmMyNcU')
})

test('.skr account derivation matches mainnet', () => {
  const a = domainAccounts('lorena.skr')
  assert.equal(a.tldAccount.toBase58(), 'F3A8kuikEiu6k2399oSJ1PWfcJYDHqpwoQ2e8psSDNuF')
  assert.equal(a.domainAccount.toBase58(), '12vVtYuHfVWfrXiUbBWvCi9dCw6LSw9PXGQ7KXXTGEA')
  assert.equal(domainAccounts('LORENA.SKR').domainAccount.toBase58(), a.domainAccount.toBase58())
})

test('resolves lorena.skr and toly.sol from captured mainnet accounts', async () => {
  const skr = await resolveDomain('lorena.skr', { rpc: fixtureRpc })
  assert.equal(skr.address, 'CFqKzghDTLaL6gnBtAyA5pDg6hLKtsVG4pTg9gkLNLR4') // same as @onsol/tldparser getOwnerFromDomainTld
  assert.equal(skr.service, 'AllDomains')
  const sol = await resolveDomain('toly.sol', { rpc: fixtureRpc })
  assert.equal(sol.address, '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY')
  assert.equal(sol.service, 'SNS')
  assert.equal(snsAccounts('toly.sol').nameAccount.toBase58(), 'FX1APjKbFu6M8GKb3dGXcZLXjxX4fGaYwvHqb5Vaee8q')
})

test('unregistered and malformed names fail closed', async () => {
  await assert.rejects(resolveDomain('nobody-here.skr', { rpc: fixtureRpc }), /not registered|not an AllDomains TLD/)
  await assert.rejects(resolveDomain('not a domain', { rpc: fixtureRpc }), /not a domain/)
  assert.equal(isDomain('seoulcoffee.skr'), true)
  assert.equal(isDomain('7xWpyaeUtWPA3SddcUeqkNZnRsSsfYQAuQDPCWidoPhb'), false)
  assert.equal(isDomain('a.b.skr'), false)
})

test('expiry follows the tldparser grace rule', () => {
  const day = 86_400_000
  const now = Date.UTC(2026, 11, 8)
  assert.equal(recordValid({ parent: '', owner: '', expiresAt: 0 }, now), true)
  assert.equal(recordValid({ parent: '', owner: '', expiresAt: now - 10 * day }, now), true)
  assert.equal(recordValid({ parent: '', owner: '', expiresAt: now - 60 * day }, now), false)
  const rec = parseNameRecord(
    Uint8Array.from(Buffer.from(fixture.accounts['12vVtYuHfVWfrXiUbBWvCi9dCw6LSw9PXGQ7KXXTGEA'].data[0], 'base64')),
  )
  assert.equal(rec.parent, 'F3A8kuikEiu6k2399oSJ1PWfcJYDHqpwoQ2e8psSDNuF')
})

test('QR payloads may name the recipient by domain', () => {
  const dp = parseScanned('dallopay://pay?to=seoulcoffee.skr&amount=12000&currency=krw&asset=USDC')
  assert.equal(dp.kind, 'payment')
  if (dp.kind === 'payment') assert.equal(dp.request.to, 'seoulcoffee.skr')
  const sp = parseScanned('solana:toly.sol?amount=0.5&label=Toly')
  assert.equal(sp.kind, 'payment')
  if (sp.kind === 'payment') {
    assert.equal(sp.request.to, 'toly.sol')
    assert.equal(sp.request.amount, 0.5)
  }
  const bare = parseScanned('lorena.skr')
  assert.deepEqual(bare, { kind: 'recipient', name: 'lorena.skr' })
})

test('live mainnet resolution', { skip: !process.env.LIVE }, async () => {
  assert.equal((await resolveDomain('lorena.skr')).address, 'CFqKzghDTLaL6gnBtAyA5pDg6hLKtsVG4pTg9gkLNLR4')
  assert.equal((await resolveDomain('toly.sol')).address, '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY')
})
