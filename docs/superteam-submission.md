# DalloPay Seeker: Superteam Earn submission

Copy each block into the matching field of the Superteam Earn form.

## Links

| | |
|---|---|
| **APK (direct download, v1.1.0)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/latest/download/dallopay-seeker.apk |
| **Release page** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/latest |
| **GitHub repository** | https://github.com/Xx1132/dallopay-seeker-mobile |
| **Proxy health check** | https://dallopay-seeker-proxy.nanna5934.workers.dev/health |
| **Circuit Breaker (live)** | https://dallopay-seeker-proxy.nanna5934.workers.dev/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=9 |
| **Guard policy / integration points** | https://dallopay-seeker-proxy.nanna5934.workers.dev/api/policy |
| **Demo video (2:37, 1080p)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.1.0/seeker-demo.mp4 |

## Project name

DalloPay Seeker: Pay-With-Anything + Rug-Pull Circuit Breaker on Solana Mobile

## One-line summary

A native Android checkout for Solana Mobile: scan a merchant QR or tap an NFC tag priced in KRW or USD and pay with any token. A fail-closed Rug-Pull Circuit Breaker scores the token on live CoinGecko data in about 0.3 s, blocks it under 60/100, and offers a one-tap USDC safe route.

## Description

DalloPay Seeker turns a Seeker phone into a crypto checkout. The flow needs a phone's camera, NFC and wallet, so it is built for mobile rather than adapted from a website.

1. **Scan.** The customer scans a merchant's DalloPay QR code with the camera, or taps an NFC sticker. The request is priced in Korean won or US dollars. Solana Pay `solana:` URLs and bare token addresses also work.
2. **Check.** The app converts the fiat price to SOL or USDC at the live CoinGecko rate and locks the quote for 30 seconds. For any SPL token, "Scan before you buy" gives a 0–100 safety score with plain-language badges: mint and freeze authority, honeypot flag, top-10 holder share, pool liquidity, sell pressure, sharp price drops and the GeckoTerminal trust score. A slippage simulator estimates price impact against the deepest Solana pool.
3. **Pay.** The customer pays from their own wallet (Seeker Wallet, Phantom, Solflare or the MWA fakewallet) with Mobile Wallet Adapter `signAndSendTransactions`. The order memo is recorded on-chain on Devnet and the app links to Solana Explorer.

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
- **Seeker Genesis Token:** SIWS through MWA, then a server-side check with `@solana-mobile/skr-genesis-token`.
- **SKR:** live SKR price on Home and a one-tap safety check.
- **Camera and NFC:** QR scanning and NFC Tap-to-Pay.
- **dApp Store readiness:** package `app.dallopay.seeker`, versionCode 1, adaptive and monochrome icons, a 512 px store icon, and permission strings for camera and NFC.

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

1. Install the APK on an Android phone or emulator, plus a Solana wallet (on an emulator: `npx solana-mobile@latest device install fakewallet`).
2. Home: Connect Wallet, then Airdrop 1 SOL (Devnet).
3. Scan & Pay: tap **Demo ₩4,500**, or scan a merchant QR.
4. Pay: check the live quote, tap Pay and approve in the wallet. A Devnet Explorer link appears once it confirms.
5. Circuit Breaker: on Pay, under *Pay with anything*, tap **BONK** to see an ALLOW. Tap the **🔥 newest launch** to see a BLOCK, then tap **Pay with USDC** (or SOL) in the sheet.
6. Token Check: tap BONK, JUP, WIF or SKR for the safety report.

## 3-minute demo video: scenario (2:37)

| # | Scene | What is shown |
|---|---|---|
| 1 | Title | DalloPay Seeker: pay with anything, protected by a rug-pull circuit breaker, powered by the CoinGecko API |
| 2 | Problem | Three questions: price in tokens now? about to rug? one tap? |
| 3 | Home *(real APK)* | Live SOL / USDC / SKR rates via the proxy, Connect Wallet (MWA) |
| 4 | Connect & airdrop *(illustrated)* | Wallet approval, 1 SOL devnet airdrop |
| 5 | Merchant *(illustrated)* | ₩12,000 → fiat-priced QR / NFC tag |
| 6 | Scan *(real APK)* | Camera QR, NFC tap, demo order |
| 7 | Checkout *(real APK)* | Won → SOL/USDC quote locked 30 s |
| 8 | Pay with anything *(v1.1 UI, live /guard data)* | BONK → score 100, ALLOW, ≈ 4.70M Bonk |
| 9 | Circuit Breaker *(v1.1 UI, live /guard data)* | Poppy +858 % / 16 h pool / $69.5K → 35, BLOCK, one tap → 9.08 USDC |
| 10 | Sign & send *(illustrated)* | MWA approval, memo with the guard result, devnet confirmation |
| 11 | Token Check *(real APK)* | Full safety report |
| 12 | Architecture | Key only in the Worker; Circuit Breaker, agent API and deep links; Powered by CoinGecko API |
| 13 | Seeker | SIWS + server-side Seeker Genesis Token check |
| 14 | Outro | Repo, APK v1.1.0, attribution |

Every scene carries an on-screen label saying which kind it is.

## Known limits (honest status, 2026-12-08)

- **CoinGecko plan.** The hosted proxy runs a Demo key, because the Analyst key is not issued yet. The code defaults to Analyst (`pro-api`) and needs one secret plus one line to switch.
- **Seeker Genesis Token lookup.** It needs a dedicated mainnet RPC (`SOLANA_MAINNET_RPC_URL`). Every keyless public node refuses or rate-limits Cloudflare Worker egress for the token-account lookup, so `/seeker/verify` returns `503 rpc_unavailable` after verifying the SIWS signature. It never reports "not a Seeker owner" by mistake.
- **Devnet settlement.** Payments settle on Devnet. Paying with a long-tail token settles in SOL there, with the token and guard result recorded in the memo. On mainnet that leg would be a token→USDC/SOL swap.
