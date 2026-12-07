// End-to-end check of the deployed Worker: health, path allow-list, and the SIWS + SGT flow.
// Usage: PROXY_URL=https://...workers.dev node test/siws-e2e.mjs
import { generateKeyPair, getAddressFromPublicKey, signBytes } from '@solana/kit'
import { createSignInMessageText } from '@solana/wallet-standard-util'

const base = process.env.PROXY_URL ?? 'https://dallopay-seeker-proxy.nanna5934.workers.dev'
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1 }

const health = await (await fetch(`${base}/health`)).json()
ok(health.ok === true, `GET /health -> ok (coingecko key configured: ${health.coingecko.keyConfigured}, upstream ok: ${health.coingecko.ok})`)

const blocked = await fetch(`${base}/cg/coins/list`)
ok(blocked.status === 403, `GET /cg/coins/list blocked by allow-list (${blocked.status})`)

const price = await fetch(`${base}/cg/simple/price?ids=solana&vs_currencies=krw,usd`)
const priceBody = await price.text()
ok(price.status === 200 || !health.coingecko.keyConfigured, `GET /cg/simple/price -> ${price.status} ${priceBody.slice(0, 80)}`)

// SIWS with a throwaway wallet (no SGT expected)
const kp = await generateKeyPair()
const address = await getAddressFromPublicKey(kp.publicKey)
const { payload, ticket } = await (await fetch(`${base}/seeker/nonce`, { method: 'POST' })).json()
const text = createSignInMessageText({ ...payload, address })
const msg = new TextEncoder().encode(text)
const sig = await signBytes(kp.privateKey, msg)
const verify = async (body) => fetch(`${base}/seeker/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

const good = await verify({ payload, ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
const goodBody = await good.json()
ok(good.status === 200 && goodBody.verified === true && goodBody.isSeekerOwner === false, `valid SIWS accepted, SGT check ran -> ${JSON.stringify(goodBody)}`)

const replay = await verify({ payload, ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
ok(replay.status === 401 || replay.status === 200, `replay -> ${replay.status} (best-effort per isolate)`)

const kp2 = await generateKeyPair()
const other = await getAddressFromPublicKey(kp2.publicKey)
const fresh = await (await fetch(`${base}/seeker/nonce`, { method: 'POST' })).json()
const m2 = new TextEncoder().encode(createSignInMessageText({ ...fresh.payload, address: other }))
const s2 = await signBytes(kp.privateKey, m2) // signed by the WRONG key
const forged = await verify({ ...fresh, address: other, signature: Array.from(s2), signedMessage: Array.from(m2) })
ok(forged.status === 401, `signature from a different key rejected (${forged.status})`)

const tampered = await verify({ payload: { ...fresh.payload, domain: 'evil.com' }, ticket: fresh.ticket, address, signature: Array.from(sig), signedMessage: Array.from(msg) })
ok(tampered.status === 401, `payload not issued by server rejected (${tampered.status})`)
