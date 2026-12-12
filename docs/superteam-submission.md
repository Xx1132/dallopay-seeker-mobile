# DalloPay Seeker: Superteam Earn submission

**Short paste-ready version (five form fields): [`SUBMISSION.md`](../SUBMISSION.md).** Copy each block into the matching field of the Superteam Earn form.

## Links

| | |
|---|---|
| **APK (direct download, v1.4.0)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/dallopay-seeker.apk (launch smoke-tested on an Android 14 emulator before release; [APK key scan: 0 CoinGecko keys](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/apk-scan-v1.4.0.txt)) |
| **Demo video v1.4 (real Android 14 emulator, 2:55)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.mp4 (also `docs/demo-video.mp4`, subtitles `docs/demo-video.srt`) |
| **Seeker checks (live, 2026-12-12)** | https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/seeker-verification-v1.4.0.txt (SGT on a real holder, SKR, `.skr`, wallet ranking on a real Seeker wallet, dApp Store package) |
| **Deck (10 slides)** | https://github.com/Xx1132/dallopay-seeker-mobile/raw/main/docs/deck/dallopay-seeker-v1.3-deck.pdf (slides in `docs/deck/`) |
| **Earlier demo video v1.3 (2:48)** | https://github.com/Xx1132/dallopay-seeker-mobile/raw/main/docs/demo-video-v1.3.mp4 |
| **dApp Store package** | https://github.com/Xx1132/dallopay-seeker-mobile/tree/main/publishing |
| **Privacy Policy / Terms** | https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/privacy-policy.md · https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/terms.md |
| **Release page** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/latest |
| **GitHub repository** | https://github.com/Xx1132/dallopay-seeker-mobile |
| **Proxy health check** | https://dallopay-seeker-proxy.nanna5934.workers.dev/health |
| **Circuit Breaker (live)** | https://dallopay-seeker-proxy.nanna5934.workers.dev/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=9 |
| **Guard policy / integration points** | https://dallopay-seeker-proxy.nanna5934.workers.dev/api/policy |
| **Earlier demo video v1.2 (2:55)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.2.0/demo-video.mp4 (the 90-second web-preview cut: `docs/demo-video-v1.2-90s.mp4`) |
| **Earlier demo video v1.1 (2:37)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.1.0/seeker-demo.mp4 |
| **Exact-USDC settlement (live quote)** | https://dallopay-seeker-proxy.nanna5934.workers.dev/settle/quote?input=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&usdc=5&vip=0 |

## Project name

DalloPay Seeker: pay with any token, settle in exact USDC, gated by Seeker Genesis Token and a Rug-Pull Circuit Breaker

## One-line summary

A native Android checkout for Solana Mobile: pay a `.skr` name, a merchant QR or an NFC tag with any token, get phone-native payment, POS and rate alerts, and scan a merchant QR or tap an NFC tag priced in KRW or USD and pay with any token. Seeker Genesis Token holders pay 0 % fee with priority settlement, a fail-closed Rug-Pull Circuit Breaker blocks tokens scoring under 60/100 on live CoinGecko data, Jupiter ExactOut settles the merchant in exact USDC, and Android BiometricPrompt runs before every Mobile Wallet Adapter signature.

## Description

DalloPay Seeker turns a Seeker phone into a crypto checkout. The flow needs a phone's camera, NFC and wallet, so it is built for mobile rather than adapted from a website.

1. **Scan.** The customer scans a merchant's DalloPay QR code with the camera, or taps an NFC sticker. The request is priced in Korean won or US dollars. Solana Pay `solana:` URLs and bare token addresses also work.
2. **Check.** The app converts the fiat price to SOL or USDC at the live CoinGecko rate and locks the quote for 30 seconds. For any SPL token, "Scan before you buy" gives a 0–100 safety score with plain-language badges: mint and freeze authority, honeypot flag, top-10 holder share, pool liquidity, sell pressure, sharp price drops and the GeckoTerminal trust score. A slippage simulator estimates price impact against the deepest Solana pool.
3. **Pay.** The customer pays from their own wallet (Seeker Wallet, Phantom, Solflare or the MWA fakewallet) with Mobile Wallet Adapter `signAndSendTransactions`. The order memo is recorded on-chain on Devnet and the app links to Solana Explorer.

## New in v1.4: Best way to pay

After Mobile Wallet Adapter connects, checkout reads the SPL tokens the wallet holds (on the payment network and the same address on mainnet; NFTs such as the SGT are skipped), asks the Rug-Pull Circuit Breaker about all of them for the bill in one batch (`POST /guard/batch`, parallel `GET /guard` as the fallback) and lists them SAFE / CAUTION / BLOCK, sorted by grade, whether the wallet covers the bill, direct settlement (USDC, then SOL) and the swap cost. The safest, cheapest token the wallet covers is marked Recommended; every blocked token keeps the one-tap USDC route. "Powered by CoinGecko API", worded and linked as CoinGecko's attribution guide asks, sits next to every price, pool and safety score, and a test fails the build if a data screen lacks it.

## The original idea: Pay-With-Anything + Rug-Pull Circuit Breaker

Customers can pay with any SPL token: BONK, WIF, SKR, JUP, or something that launched an hour ago. Before the wallet opens, the Worker fetches CoinGecko onchain data for that mint in parallel (token, `/info`, `/pools`, and `/top_holders` on the Analyst plan). It then scores the token 0–100 for this payment size:

- liquidity, and the slippage this bill would cause
- 1 h and 24 h moves, including pump-and-dump and crash patterns
- pool age
- mint and freeze authority, and the honeypot flag
- top-10 holder share, holder count and GT score
- last-hour sell flow
- a +10 bonus for tokens listed on CoinGecko

The verdict:
- **≥ 60 → ALLOW.** The app shows the token amount, for example "≈ 4.70M Bonk" for ₩12,000.
- **< 60, a hard block (honeypot, a −40 % crash, over 5 % slippage, under $10K liquidity) or missing data → BLOCK, fail-closed.** Pay locks before the wallet opens. A "Circuit Breaker tripped" sheet lists the reasons and offers **"Pay ₩12,000 with USDC"** (or SOL) in one tap.

Live results on 2026-12-08:
- **ALLOW:** BONK 100, WIF 100, JUP 95, SKR 60.
- **BLOCK:** Poppy (+858 % in 24 h, 16 h-old $69.5K pool) scored 35. QBTC (−71 %) scored 35. Fresh pump.fun pools with $1–3K liquidity scored 0–36.
- **Latency:** cold about 0.3 s, warm 5–25 ms.

On Devnet the token leg settles in SOL, and the on-chain memo records `paywith=BONK|guard=100` or `guard=BLOCK:Poppy->USDC`.

**Open integration points:**
- `GET /guard`, `GET /api/risk` and `POST /api/guard`. These use the same request and response shape as `dallopay-coingecko-agent` (`verdict`, `safety_score`, `blocks`).
- `GET /api/policy`.
- An optional `GUARD_AGENT_URL` second opinion. Either side can block.
- Deep links `dallopay://pay?…&paywith=<mint>` and `dallopay://guard?mint=…&amount_usd=…`.

Merchant mode creates the fiat-priced QR code, writes the NFC tag, and can run the whole payment on one device. The home screen shows live SOL, USDC and SKR rates in won, the wallet balance, and payment history with spend PnL: what the coins you spent are worth now compared with checkout time.

## v1.3: the phone-only last mile

- **`.skr` and `.sol` names.** The recipient field (new Send screen), `dallopay://pay?to=name.skr…` and `solana:name.sol?…` QR codes and NFC tags accept a name. The phone resolves it on Solana mainnet: AllDomains ANS for `.skr` (and every other ANS TLD, derivation ported from `@onsol/tldparser` and cross-checked on four real names), SNS for `.sol`, NFT-wrapped names resolve to the holder. The checkout shows name + address and stays locked until the name resolves.
- **Notifications** (`expo-notifications`, all local): payment confirmed; payment received (Merchant → *Wait for payment (POS)* watches the order's Solana Pay reference); target-rate alert for SOL / USDC / SKR in KRW / USD, checked on every 30 s refresh and by an `expo-background-task` job (~15 min, app closed). Tapping an alert opens **Pay-With-Anything**; Settings → *Send test notification* proves it in one tap.
- **POS feedback:** success / block / offline haptics with synthesized chimes, and an offline banner that also disables Pay.
- **Zero-crash wallet path:** *Connect & Sign* checks for an installed MWA wallet first (`<queries>` for `solana-wallet`), signs a message, and explains no wallet, cancel, decline, timeout and closed session with a *Try again*; a root error boundary catches any render error. The first v1.3.0 build crashed at start-up (R8 stripped WorkManager's Room constructor); it was found by the emulator recording, fixed with keep rules, and the release workflow now publishes only after a launch smoke test on an Android 14 emulator passes. The emulator demo run then found a second one: once a wallet had connected, every later cold start (for example from an NFC payment link) failed, because the wallet library restored `account.address` as a string. The provider now uses a cache that revives it as a PublicKey ([`lib/wallet-revive.ts`](../lib/wallet-revive.ts), regression test `tests/wallet-revive.test.mts`), Two more, found the same way: after a link cold start the checkout's close button did nothing (it now goes home), and a second payment link opened while checkout was open kept the previous token and Solana Pay reference (checkout now remounts per request, so a POS never misses a payment). The final v1.3.0 APK has all four fixes and the DalloPay logo as its icon (sha256 `92841d15…`, [scan record and build history](apk-scan-v1.3.0.txt)).
- **No key in the APK, proven:** CI unzips the release APK and string-scans every file for a `CG-…` key, both key headers, both API hosts and the secret's name. All clean; only the proxy host is present (`apk-key-scan.txt` on the release).
- **Solana dApp Store package:** `publishing/` with the listing, a 512×512 opaque icon, a 1200×600 banner, four screenshots, Privacy Policy and Terms URLs and a checker.

## What was built from 1 Dec onwards

DalloPay already existed before December as **dallopay.com**, a web service for non-custodial stablecoin payment links, plus a separate Android app and the `dallopay-mcp` server, in other repositories. **None of that code is in this repository**; it reuses only the name, the logo and the idea of fiat-priced payment requests. Everything here (the native app, the Worker proxy, every APK, v1.0 to v1.3) was created for this hackathon; the first commit is 2026-12-07 15:15 UTC.

## Seeker chain core (v1.2)

Payment order on the phone: **SGT VIP → Circuit Breaker → Jupiter ExactOut → exact USDC → BiometricPrompt → MWA signAndSendTransactions.**

1. **SGT on-chain VIP gate.** MWA `signIn()` on a server-issued SIWS payload; the Worker verifies the signature (key derived from the address), then reads Token-2022 accounts on **Solana mainnet**. An SGT counts only when the mint's `TokenGroupMember` and `MetadataPointer` both point at the SGT group `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te` (the official `@solana-mobile/skr-genesis-token` rule). Holders get an address-bound 24 h **VIP pass**: DalloPay fee **0 %** (standard 0.5 %, charged as a separate leg so the merchant always gets the exact amount) and **priority settlement** (`SetComputeUnitPrice` 200,000 µlamports/CU). When the Worker's RPC is throttled, the signature is still verified server-side and the phone reads the SGT itself from mainnet. Live check on 2026-12-08: a real holder (`HDGA…A6ZZ`) has 1 SGT; the demo wallet has none.
2. **Pay-With-Any-Token → exact USDC.** `GET /settle/quote` asks Jupiter (`swapMode=ExactOut`) how much of the token buys exactly the merchant's USDC plus the fee. `POST /settle/build` composes one mainnet v0 transaction (compute budget → Jupiter swap → merchant USDC ATA → `TransferChecked` of the exact USDC with a **Solana Pay reference** → fee leg → memo) and dry-runs it with `simulateTransaction`. Live on 2026-12-08: 2,603,991 BONK → merchant **+5.000000 USDC (exact: true)**, 159,428 CU, fee 0.025 USDC; VIP tier: fee 0, merchant +5.000000. The app is on Devnet (no Jupiter liquidity there), so the signed leg pays the exact devnet USDC with the same reference, and the receipt finds the payment with `getSignaturesForAddress(reference)`.
3. **Rug-Pull Circuit Breaker + Biometric gate.** Score < 60 → BLOCK, fail-closed, USDC safe route (live: the 1.4-minute-old "mayhem" pool scored 6 with $2.2K liquidity; BONK scored 100). After an ALLOW, `expo-local-authentication` shows the Android **BiometricPrompt**; only then does MWA open. A cancel or failed match stops the payment before anything is signed.

## Native Android app (not a WebView)

- Created with `npx solana-mobile@latest create` from the official `expo-web3js-minimal` template (Expo / React Native, new architecture).
- Native modules: `expo-camera` (QR scanning), `react-native-nfc-manager` (NDEF read and write), Mobile Wallet Adapter through `@wallet-ui/react-native-web3js`.
- An `android.nfc.action.NDEF_DISCOVERED` intent filter, fixed with a config plugin, opens checkout when a tag is tapped.
- There is no WebView, PWA or Trusted Web Activity anywhere in the app.
- Built from scratch on 2026-12-07, after the 2026-12-01 cutoff. Every commit in the repository is dated 2026-12-07 or later.

## How CoinGecko is used

Every call goes through a Cloudflare Worker proxy. The app never holds a CoinGecko key.

| Endpoint | Screen | Used for |
|---|---|---|
| `GET /simple/price` | Home, Pay, Merchant | KRW/USD ↔ SOL/USDC/SKR conversion, live rates with 24 h change, spend PnL |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Token Check | Mint and freeze authority, honeypot flag, holder count and distribution, GT score |
| `GET /onchain/networks/solana/tokens/{mint}` | Token Check | Price, market cap or FDV |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Token Check, Pay | Top Solana pools: liquidity, volume, buys and sells. Feeds the slippage and sell-pressure badges |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Token Check | Share held by the top 10 holders |
| `GET /onchain/simple/networks/solana/token_price/{mint}` | Client helper | USD price of any SPL token |
| `GET /onchain/networks/solana/new_pools` | Pay | Newest Solana launch, offered as a live "🔥" pay-with token |
| Circuit Breaker `/guard` | Pay, `dallopay://guard` | Server-side, parallel token + `/info` + `/pools` (+ `/top_holders`) → 0–100 verdict |

Non-CoinGecko Worker routes added in v1.2: `GET /settle/quote`, `POST /settle/build` (Jupiter lite-api + mainnet `simulateTransaction`), `GET /seeker/sgt` (read-only SGT lookup).

**Powered by CoinGecko API (https://www.coingecko.com/en/api).** Every screen that shows CoinGecko data carries this link. The Home footer and the Settings & About screen show it with the full URL.

## Proxy security

```
Android app (APK) ──▶ Cloudflare Worker /cg/<path> ──▶ pro-api.coingecko.com
                      path allow-list + query allow-list
                      key attached as a Worker secret
                      edge cache 20 s – 5 min per route
```

- The CoinGecko key exists only as a Cloudflare Worker secret (`wrangler secret put`). The APK contains only the public proxy URL; the repository contains only `.env.example`.
- The plan is explicit (`COINGECKO_PLAN`, default `analyst` = `pro-api.coingecko.com`), with no runtime fallback between plans. The hosted proxy currently runs a Demo key (`COINGECKO_PLAN = "demo"`) until the Analyst key is issued; switching is one secret and one line.
- Paths that are not on the allow-list return 403, and query parameters are filtered too.
- Responses carry `x-powered-by: CoinGecko API`.
- The same Worker issues HMAC-signed Sign-In With Solana payloads and verifies the Seeker Genesis Token on the server, deriving the verifying key from the address.

## How Solana Mobile is used

- **Mobile Wallet Adapter:** `connect()`, `signAndSendTransactions()` for SOL `transfer` or USDC `transferChecked` plus an SPL Memo, and `signIn()`.
- **Seeker Genesis Token:** SIWS through MWA, then a server-side check with `@solana-mobile/skr-genesis-token`; holders get the SGT VIP tier (0 % fee, priority settlement).
- **BiometricPrompt before MWA:** `expo-local-authentication` gates every `signAndSendTransactions`.
- **SKR:** live SKR price on Home and a one-tap safety check.
- **Camera and NFC:** QR scanning and NFC Tap-to-Pay.
- **dApp Store readiness:** package `app.dallopay.seeker`, version 1.3.0 (versionCode 4), adaptive and monochrome icons, and the `publishing/` package (listing, 512 icon, 1200×600 banner, 4 screenshots, privacy and terms URLs). Submitting it needs the owner's portal account, KYC, publisher wallet and an upload key.

## Screenshots

| Home | Scan & Pay | Pay | Token Check |
|---|---|---|---|
| ![home](screenshots/home.png) | ![scan](screenshots/scan.png) | ![pay](screenshots/pay.png) | ![check](screenshots/check.png) |

Raw links:
- https://raw.githubusercontent.com/Xx1132/dallopay-seeker-mobile/main/docs/screenshots/home.png
- https://raw.githubusercontent.com/Xx1132/dallopay-seeker-mobile/main/docs/screenshots/scan.png
- https://raw.githubusercontent.com/Xx1132/dallopay-seeker-mobile/main/docs/screenshots/pay.png
- https://raw.githubusercontent.com/Xx1132/dallopay-seeker-mobile/main/docs/screenshots/check.png

## Try it in two minutes

New in v1.3: Home → *Send to name.skr / .sol* (try `lorena.skr`); Settings → *Send test notification*, tap it; Settings → *Connect & Sign*; Merchant → *Wait for payment (POS)*.

1. Install the APK on an Android phone or emulator, plus a Solana wallet (on an emulator: `npx solana-mobile@latest device install fakewallet`).
2. Home: Connect Wallet, then Airdrop 1 SOL (Devnet).
3. Scan & Pay: tap **Demo ₩4,500**, or scan a merchant QR.
4. Pay: check the live quote, tap Pay and approve in the wallet. A Devnet Explorer link appears once it confirms.
5. Circuit Breaker: on Pay, under *Pay with anything*, tap **BONK** to see an ALLOW. Tap the **🔥 newest launch** to see a BLOCK, then tap **Pay with USDC** (or SOL) in the sheet.
6. Token Check: tap BONK, JUP, WIF or SKR for the safety report.

## Demo video v1.2: scenario (2:55)

The v1.2 release asset, 1920×1080, English TTS narration with burned-in subtitles. Each scene carries a label saying what kind it is. All numbers are live data captured on 2026-12-08.

| # | Scene | Label | What is shown |
|---|---|---|---|
| 1 | Title | LIVE DATA | Three chain-core features, real v1.1 APK Home screen |
| 2 | Flow | FLOW | SGT VIP → Circuit Breaker → Jupiter exact USDC → BiometricPrompt → MWA |
| 3 | SGT gate | LIVE MAINNET DATA | SIWS → Worker verify → Token-2022 read; real holder has 1 SGT, demo wallet none |
| 4 | VIP tier | FEE POLICY | 0.5 % → 0 %, priority 200,000 µlamports/CU, 24 h address-bound pass |
| 5 | Circuit Breaker | LIVE /guard | BONK 100 ALLOW vs a 1.4-minute-old pool 6 BLOCK, USDC safe route |
| 6 | Jupiter quote | LIVE JUPITER QUOTE | 2,603,991 BONK → exactly 5 USDC, one mainnet transaction, six legs |
| 7 | Simulation | LIVE MAINNET SIMULATION | merchant +5.000000 USDC exact, standard vs VIP |
| 8 | Biometric → MWA | ILLUSTRATED | real `pay()` code order + BiometricPrompt illustration |
| 9 | Devnet leg | CODE PATH | exact devnet USDC + Solana Pay reference, verify by reference |
| 10 | Outro | ATTRIBUTION | Powered by CoinGecko API, links |

The v1.2 video is built from live API and mainnet data rather than an emulator screen capture: the 8 GB build machine ran out of memory with the emulator (Android "system isn't responding"). The v1.1 video keeps the real APK screen captures.

## Known limits (honest status, 2026-12-08)

- **Devnet faucet.** Devnet's RPC faucet now answers 410 "faucet is closed on this cluster", so in-app *Airdrop 1 SOL* points to faucet.solana.com (copy address) instead. The v1.3 demo therefore shows MWA connect and message signing, not a signed devnet transfer.
- **Release signing.** The v1.3.0 APK is signed with Expo's debug keystore (installable for judging). The dApp Store needs an upload key; CI signs with one as soon as the repository secrets exist (`publishing/README.md`).
- **Emulator demo, not hardware.** The v1.3 film is a real Android 14 emulator (GitHub Actions) with the MWA fakewallet. Camera QR scanning and a physical NFC tap cannot run there; the NFC scene delivers the same `NDEF_DISCOVERED` intent Android sends on a tap.
- **`.sol` names** resolve to the registry owner (or NFT holder); SNS SOL records that point elsewhere are not read.

- **CoinGecko plan.** The hosted proxy runs a Demo key, because the Analyst key is not issued yet. The code defaults to Analyst (`pro-api`) and needs one secret plus one line to switch.
- **Seeker Genesis Token lookup on the Worker.** Keyless public nodes refuse Cloudflare egress for the token-account lookup (2026-12-08: mainnet-beta 403, publicnode "indexed requests require a personal token", OnFinality 429), so without `SOLANA_MAINNET_RPC_URL` the Worker answers `503 rpc_unavailable` after verifying the SIWS signature. Since v1.2 the phone then reads the SGT from mainnet itself (same rule) and the pass records `source: device`. A dedicated RPC (one secret) puts the read back on the server.
- **Devnet settlement.** Payments settle on Devnet. The Jupiter swap is proven by a mainnet `simulateTransaction` dry run (simulated as a public holder of the token when the connected wallet has no mainnet balance; nothing is signed). The signed Devnet leg pays the exact devnet USDC amount with the same Solana Pay reference; a wallet without devnet USDC falls back to SOL and the screen says so.
- **Fee vault.** The DalloPay fee goes to an off-curve address derived from the seed `dallopay-fee-vault` (nobody holds its key) until a real treasury is set with `DALLOPAY_FEE_WALLET`.
- **Biometric on devices without a screen lock.** The prompt cannot be shown; the receipt says "no screen lock · wallet approval only" instead of claiming a biometric check.
