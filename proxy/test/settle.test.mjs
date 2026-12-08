import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FEE_POLICY, feeUnits, settleQuote } from '../src/settle.js'

test('standard tier pays 0.5% on top, rounded up to the micro-USDC', () => {
  assert.equal(FEE_POLICY.standardBps, 50)
  assert.equal(feeUnits(5_000_000n, false), 25_000n)
  assert.equal(feeUnits(1n, false), 1n)
})

test('SGT VIP pays no DalloPay fee', () => {
  assert.equal(feeUnits(5_000_000n, true), 0n)
})

test('quote rejects bad input before calling Jupiter', async () => {
  assert.equal((await settleQuote(new URLSearchParams({ input: 'nope', usdc: '5' }))).status, 400)
  assert.equal((await settleQuote(new URLSearchParams({ input: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', usdc: '-1' }))).status, 400)
  const direct = await settleQuote(new URLSearchParams({ input: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', usdc: '2.5' }))
  assert.equal(direct.body.direct, true)
})
