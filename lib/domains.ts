/**
 * Solana name resolution for the recipient field and for scanned QR codes.
 *
 *   name.skr  (and every other AllDomains TLD: .abc, .bonk, .poor, …)  → AllDomains ANS, read on MAINNET
 *   name.sol                                                            → SNS (Bonfida), read on MAINNET
 *
 * The AllDomains derivation below is the one in the official `@onsol/tldparser` package (v1.2.1,
 * `getOwnerFromDomainTld`), rewritten without its ethers/borsh dependencies so it fits the APK:
 *   hashed(x)      = sha256("ALT Name Service" + x)
 *   origin         = PDA(ANS, [hashed("ANS"), 0×32, 0×32])                (= 3mX9b4…MyNcU)
 *   tldAccount     = PDA(ANS, [hashed(".skr"), 0×32, origin])
 *   domainAccount  = PDA(ANS, [hashed("name"), 0×32, tldAccount])
 *   owner          = NameRecordHeader.owner (bytes 40..72), valid while not expired (50-day grace);
 *                    if the owner is the domain's NFT record PDA the domain is wrapped as an NFT, and the
 *                    holder of that NFT is the owner.
 *
 * Resolution never guesses: an unknown, expired or unreadable name throws, and the caller shows why.
 * This file must not import '@/…' so node can run it in tests (node --experimental-strip-types).
 */
import { PublicKey } from '@solana/web3.js'
import { sha256 } from '@noble/hashes/sha2'

export const ANS_PROGRAM = new PublicKey('ALTNSZ46uaAUU7XUV6awvdorLGqAsPwa9shm7h4uP2FK')
export const TLD_HOUSE_PROGRAM = new PublicKey('TLDHkysf5pCnKsVA4gXpNvmy7psXLPEu4LAdDJthT9S')
export const NAME_HOUSE_PROGRAM = new PublicKey('NH3uX6FtVE2fNREAioP7hm5RaozotZxeL6khU1EHx51')
export const ROOT_ANS = '3mX9b4AZaQehNoQGfckVcmgmA6bkBoFcbLj9RMmMyNcU'
const NAME_RECORD_DISCRIMINATOR = [68, 72, 88, 44, 15, 167, 103, 243]
const NFT_RECORD_DISCRIMINATOR = [174, 190, 114, 100, 177, 14, 90, 254]
const GRACE_MS = 50 * 24 * 60 * 60 * 1000
const ZERO = new Uint8Array(32)

export const DOMAIN_RPCS = ['https://api.mainnet-beta.solana.com', 'https://api.mainnet.solana.com']
export const SNS_PROGRAM = new PublicKey('namesLPneVptA9Z5rqUDD9tMTWEJwofgaYwp8cawRkX')
export const SNS_SOL_ROOT = new PublicKey('58PwtjSDuFHuUkYjH9BYnnQKHfwo9reZhC2zMJv9JPkx')
export const SNS_NFT_PROGRAM = new PublicKey('nftD3vbNkNqfj2Sd3HZwbpw4BxxKWr4AjGb9X38JeZk')

export type Resolved = {
  name: string
  address: string
  service: 'AllDomains' | 'SNS'
  /** true when the domain is wrapped as an NFT and the owner is the NFT holder */
  viaNft?: boolean
  /** mainnet RPC host (AllDomains) or resolver host (SNS) */
  source: string
}

/** `name.skr`, `sub-name.sol` … one label, one TLD, lowercase letters, digits, '-' and '_' */
export function isDomain(text: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,62}\.[a-z0-9]{2,15}$/i.test(text.trim())
}

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s)
}

export function hashedName(name: string): Uint8Array {
  return sha256(utf8('ALT Name Service' + name))
}

function nameAccount(hash: Uint8Array, parent?: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([hash, ZERO, parent ? parent.toBytes() : ZERO], ANS_PROGRAM)[0]
}

export function originAccount(): PublicKey {
  return nameAccount(hashedName('ANS'))
}

/** The ANS accounts a domain lives at (pure, no network). */
export function domainAccounts(domain: string) {
  const [label, tldRaw] = domain.trim().toLowerCase().split('.')
  const tld = '.' + tldRaw
  const tldAccount = nameAccount(hashedName(tld), originAccount())
  const domainAccount = nameAccount(hashedName(label), tldAccount)
  const tldHouse = PublicKey.findProgramAddressSync([utf8('tld_house'), utf8(tld)], TLD_HOUSE_PROGRAM)[0]
  const nameHouse = PublicKey.findProgramAddressSync([utf8('name_house'), tldHouse.toBytes()], NAME_HOUSE_PROGRAM)[0]
  const nftRecord = PublicKey.findProgramAddressSync(
    [utf8('nft_record'), nameHouse.toBytes(), domainAccount.toBytes()],
    NAME_HOUSE_PROGRAM,
  )[0]
  return { label, tld, tldAccount, domainAccount, tldHouse, nameHouse, nftRecord }
}

function b64(data: string): Uint8Array {
  // atob exists in Hermes and in node
  const bin = atob(data)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function u64le(b: Uint8Array, at: number): number {
  let n = 0
  for (let i = 7; i >= 0; i--) n = n * 256 + b[at + i]
  return n
}

export type NameRecord = { parent: string; owner: string; expiresAt: number }

/** NameRecordHeader: discriminator(8) parent(32) owner(32) class(32) expiresAt(u64) createdAt(u64) … */
export function parseNameRecord(data: Uint8Array): NameRecord {
  if (data.length < 8 + 32 * 3 + 16) throw new Error('Name record is too short')
  if (!NAME_RECORD_DISCRIMINATOR.every((v, i) => data[i] === v)) throw new Error('Not an AllDomains name record')
  return {
    parent: new PublicKey(data.slice(8, 40)).toBase58(),
    owner: new PublicKey(data.slice(40, 72)).toBase58(),
    expiresAt: u64le(data, 104) * 1000,
  }
}

/** NftRecord: discriminator(8) tag(u8) bump(u8) nameAccount(32) owner(32) nftMint(32) tldHouse(32) */
export function parseNftRecord(data: Uint8Array): { active: boolean; mint: string } {
  if (!NFT_RECORD_DISCRIMINATOR.every((v, i) => data[i] === v)) throw new Error('Not an AllDomains NFT record')
  return { active: data[8] === 1, mint: new PublicKey(data.slice(10 + 64, 10 + 96)).toBase58() }
}

/** Same rule as tldparser: a record is valid if it never expires or is inside the grace period. */
export function recordValid(r: NameRecord, now = Date.now(), parentExpiresAt = 0): boolean {
  if (r.expiresAt === 0) return true
  return r.expiresAt + (parentExpiresAt || GRACE_MS) > now
}

type Rpc = <T>(method: string, params: unknown[]) => Promise<{ result: T; host: string }>

export function mainnetRpc(urls: string[] = DOMAIN_RPCS, fetchImpl: typeof fetch = fetch): Rpc {
  return async <T>(method: string, params: unknown[]) => {
    let last: unknown
    for (const url of urls) {
      try {
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        })
        const j = await res.json()
        if (res.ok && !j.error) return { result: j.result as T, host: new URL(url).host }
        last = new Error(`${new URL(url).host}: ${j?.error?.message ?? res.status}`)
      } catch (e) {
        last = e
      }
    }
    throw last instanceof Error ? last : new Error('Mainnet RPC unavailable')
  }
}

type AccountInfo = { data: [string, string]; owner: string } | null

export async function resolveAllDomains(domain: string, rpc: Rpc = mainnetRpc()): Promise<Resolved> {
  const name = domain.trim().toLowerCase()
  const a = domainAccounts(name)
  const accounts = await rpc<{ value: AccountInfo[] }>('getMultipleAccounts', [
    [a.domainAccount.toBase58(), a.tldAccount.toBase58(), a.nftRecord.toBase58()],
    { encoding: 'base64', commitment: 'confirmed' },
  ])
  const [domainInfo, tldInfo, nftInfo] = accounts.result.value
  if (!tldInfo) throw new Error(`${a.tld} is not an AllDomains TLD`)
  if (!domainInfo) throw new Error(`${name} is not registered`)
  const record = parseNameRecord(b64(domainInfo.data[0]))
  const tldRecord = parseNameRecord(b64(tldInfo.data[0]))
  if (!recordValid(record, Date.now(), tldRecord.expiresAt)) throw new Error(`${name} has expired`)
  if (record.owner !== a.nftRecord.toBase58())
    return { name, address: record.owner, service: 'AllDomains', source: accounts.host }
  // wrapped as an NFT: the owner is whoever holds the NFT
  if (!nftInfo) throw new Error(`${name} is wrapped but its NFT record is missing`)
  const nft = parseNftRecord(b64(nftInfo.data[0]))
  if (!nft.active) throw new Error(`${name} has no active NFT record`)
  const owner = await nftHolder(rpc, nft.mint, name)
  return { name, address: owner, service: 'AllDomains', viaNft: true, source: accounts.host }
}

/** SNS account of `name.sol` (pure): PDA(names…, [sha256("SPL Name Service"+name), 0×32, .sol root]) */
export function snsAccounts(domain: string) {
  const label = domain
    .trim()
    .toLowerCase()
    .replace(/\.sol$/, '')
  const hash = sha256(utf8('SPL Name Service' + label))
  const nameAccount = PublicKey.findProgramAddressSync([hash, ZERO, SNS_SOL_ROOT.toBytes()], SNS_PROGRAM)[0]
  const nftRecord = PublicKey.findProgramAddressSync([utf8('nft_record'), nameAccount.toBytes()], SNS_NFT_PROGRAM)[0]
  const nftMint = PublicKey.findProgramAddressSync([utf8('tokenized_name'), nameAccount.toBytes()], SNS_NFT_PROGRAM)[0]
  return { label, nameAccount, nftRecord, nftMint }
}

/**
 * SNS `.sol`: the registry owner (bytes 32..64 of the name account), or the holder of the tokenized
 * name NFT. SOL records that point a name somewhere else are not read; the owner is who gets paid.
 */
export async function resolveSns(domain: string, rpc: Rpc = mainnetRpc()): Promise<Resolved> {
  const name = domain.trim().toLowerCase()
  const a = snsAccounts(name)
  const info = await rpc<{ value: AccountInfo }>('getAccountInfo', [
    a.nameAccount.toBase58(),
    { encoding: 'base64', commitment: 'confirmed' },
  ])
  if (!info.result.value) throw new Error(`${name} is not registered on SNS`)
  const data = b64(info.result.value.data[0])
  if (data.length < 96) throw new Error(`${name}: unreadable SNS record`)
  const owner = new PublicKey(data.slice(32, 64)).toBase58()
  if (owner !== a.nftRecord.toBase58()) return { name, address: owner, service: 'SNS', source: info.host }
  const holder = await nftHolder(rpc, a.nftMint.toBase58(), name)
  return { name, address: holder, service: 'SNS', viaNft: true, source: info.host }
}

async function nftHolder(rpc: Rpc, mint: string, name: string): Promise<string> {
  const largest = await rpc<{ value: { address: string; amount: string }[] }>('getTokenLargestAccounts', [
    mint,
    { commitment: 'confirmed' },
  ])
  const holderAccount = largest.result.value.find((v) => v.amount === '1')?.address
  if (!holderAccount) throw new Error(`Nobody holds the ${name} NFT`)
  const holder = await rpc<{ value: { data: { parsed: { info: { owner: string } } } } | null }>('getAccountInfo', [
    holderAccount,
    { encoding: 'jsonParsed', commitment: 'confirmed' },
  ])
  const owner = holder.result.value?.data?.parsed?.info?.owner
  if (!owner) throw new Error(`Could not read the ${name} NFT holder`)
  return owner
}

/** `name.sol` → SNS, any other TLD (`.skr`, …) → AllDomains. Both read Solana mainnet. */
export async function resolveDomain(
  domain: string,
  opts: { rpc?: Rpc; fetchImpl?: typeof fetch } = {},
): Promise<Resolved> {
  const name = domain.trim().toLowerCase()
  if (!isDomain(name)) throw new Error(`${domain} is not a domain name`)
  const rpc = opts.rpc ?? mainnetRpc(DOMAIN_RPCS, opts.fetchImpl)
  if (name.endsWith('.sol')) return resolveSns(name, rpc)
  return resolveAllDomains(name, rpc)
}
