# DalloPay Seeker — Scan, Check & Tap-to-Pay on Solana

> **Non-custodial NFC stablecoin checkout for Solana Seeker · Solana dApp Store package ready (v1.4.0)**<br>
> Tap an NFC tag or scan a merchant QR priced in ₩/$, see the live CoinGecko rate and a rug-pull safety score for this bill, and pay from your own wallet with Mobile Wallet Adapter. A native Android app (Expo / React Native), not a WebView.

<p align="center">
  <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.mp4"><b>▶️ 2:55 Android 14 Emulator Demo Video</b></a>
  &nbsp;·&nbsp; <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/dallopay-seeker.apk"><b>⬇️ v1.4.0 Verified APK</b></a>
  &nbsp;·&nbsp; <a href="publishing/config.yaml"><b>🏪 dApp Store Config</b></a>
  &nbsp;·&nbsp; <a href="SUBMISSION.md">Superteam submission</a>
</p>
<p align="center"><sub>APK checks: <a href="docs/apk-scan-v1.4.0.txt">0 CoinGecko keys in the APK</a> (CI + local re-scan, sha256 <code>1f547c0f…</code>, signed with the DalloPay upload key) · <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/launch-smoke.txt">launch smoke test on Android 14</a> · <a href="docs/seeker-verification-v1.4.0.txt">live Seeker checks</a> · <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/tag/v1.4.0">release notes</a></sub></p>

**[Powered by CoinGecko API](https://www.coingecko.com/en/api/?utm_source=dallopay-seeker&utm_medium=referral)**: every price, pool and safety score in the app comes from these CoinGecko endpoints, called live through our Cloudflare Worker ([`proxy/`](proxy/src/index.js), the key never ships in the APK):

| CoinGecko endpoint | What it does in the payment flow |
|---|---|
| `GET /simple/price` (SOL · USDC · SKR in KRW / USD, 24 h change) | converts the ₩/$ bill to SOL or USDC at checkout (30 s quote lock), Home rates, spend PnL, rate alerts |
| `GET /onchain/networks/solana/tokens/{mint}` · `/info` · `/pools` | Rug-Pull Circuit Breaker: a 0–100 score **for this bill size** (liquidity, slippage, 1 h / 24 h moves, pool age, mint & freeze authority, honeypot, holders, GT score) before the wallet opens; also ranks the wallet's tokens in *Best way to pay* |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | top-10 holder share (Analyst plan; the hosted proxy runs a Demo key today, so the scorer uses `/info`'s holder distribution) |
| `GET /onchain/networks/solana/new_pools` | the newest Solana launch, offered as the live "🔥" token the breaker blocks |

The dApp Store package ([`publishing/`](publishing/)) passes every portal limit in `node publishing/check.mjs`; the portal submission itself needs the publisher's KYC, publisher wallet and publisher wallet; the v1.4.0 APK is already signed with DalloPay's own upload key (certificate `CN=DalloPay Seeker`, SHA-256 `2420bb75…`, [scan record](docs/apk-scan-v1.4.0.txt)).

<p align="center">
  <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.mp4"><img src="docs/demo-poster-v1.4.jpg" width="720" alt="Demo video v1.4: a real Android 14 emulator running the v1.4.0 release APK"></a><br>
  <b>▶️ <a href="https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.mp4">Demo video v1.4</a></b> (2:55, real Android 14 emulator, English narration, <a href="docs/demo-video.srt">subtitles</a>) · also <a href="docs/demo-video.mp4"><code>docs/demo-video.mp4</code></a>
</p>

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/v1.4/1-best-way-to-pay.png" width="200" alt="Best way to pay: the wallet's tokens ranked SAFE / CAUTION / BLOCK"><br><sub><b>Best way to pay</b><br>your tokens, ranked for this bill</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/v1.4/2-rugpull-blocked.png" width="200" alt="Rug-Pull Circuit Breaker blocking a token launched minutes ago"><br><sub><b>Circuit Breaker</b><br>a minutes-old token, blocked</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/v1.4/3-pay-skr.png" width="200" alt="Paying lorena.skr, resolved on Solana mainnet"><br><sub><b>Pay name.skr</b><br>resolved on mainnet</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/v1.4/4-merchant.png" width="200" alt="Merchant mode: a fiat-priced QR and NFC tag"><br><sub><b>Merchant</b><br>₩-priced QR · NFC · POS</sub></td>
  </tr>
</table>

| Seeker feature | In DalloPay Seeker v1.4.0 | Code · proof |
|---|---|---|
| 🪪 **SGT** (Seeker Genesis Token) | Sign-In With Solana through MWA, then a mainnet check with the official rule (Token-2022 `TokenGroupMember` + `MetadataPointer` → group `GT22s8…`). Holders get the VIP tier: **0 % DalloPay fee + priority settlement**. If the Worker's RPC is throttled, the phone reads the SGT itself. | [`lib/sgt.ts`](lib/sgt.ts), [`proxy/src/index.js`](proxy/src/index.js) · live: SGT holder → 1 SGT, non-holder → 0 ([record](docs/seeker-verification-v1.4.0.txt)) |
| 🪙 **SKR** | Pay with SKR behind the Circuit Breaker (live: ALLOW 60/100 for $10, graded CAUTION), SKR price and target-rate alerts, and pay **`name.skr`** (AllDomains, resolved on mainnet before signing). | [`lib/domains.ts`](lib/domains.ts), [`components/token-recommendations.tsx`](components/token-recommendations.tsx) · live: `lorena.skr` → `CFqK…NLR4` |
| 📶 **NFC** | Tap a DalloPay tag to pay: an `NDEF_DISCOVERED` intent cold-starts the app into checkout. Merchants write a ₩/$-priced request to any NDEF sticker. | [`lib/nfc.ts`](lib/nfc.ts), [`app.json`](app.json) intent filter · in the demo video |
| 🏪 **dApp Store Ready** | Listing, icon, banner and five 1080×2400 screenshots in [`publishing/`](publishing/), release `1.4.0` / versionCode `5` pointing at the v1.4.0 APK, signed with DalloPay's upload key ([scan record](docs/apk-scan-v1.4.0.txt)); [`publishing/check.mjs`](publishing/check.mjs) checks every portal limit. | `node publishing/check.mjs` → all ok ([record](docs/seeker-verification-v1.4.0.txt)) |


---

### ⭐ New in v1.4: Best way to pay

After Mobile Wallet Adapter connects, checkout reads the SPL tokens the wallet holds (on the payment network, and the same address on mainnet; NFTs such as the SGT are skipped), asks the Rug-Pull Circuit Breaker about **all of them for this bill in one batch** (`POST /guard/batch`, parallel `GET /guard` as the fallback; live on the hosted Worker since 2026-12-12: BONK, USDC and SKR for a $10 bill in one request, 0.44 s) and lists them:

| Grade | Rule | What you can do |
|---|---|---|
| 🟢 **SAFE** | ALLOW, score ≥ 80, no red flag | pay; shows the estimated token amount and swap cost |
| 🟡 **CAUTION** | ALLOW, but score 60–79 or a red flag the score absorbed (e.g. active mint authority) | pay, with the reasons one tap away |
| 🔴 **BLOCK** | the guard said BLOCK, or no answer (fail-closed) | no amount; a one-tap **Pay $X in USDC** safe route |

Order: grade → can the wallet cover the bill → settles without a swap (USDC, then SOL) → estimated swap cost → score. The first token that is not BLOCK and that the wallet covers is **Recommended** (USDC when it covers the bill), and a recommended USDC/SOL is preselected until the customer chooses. Code: [`lib/token-ranking.ts`](lib/token-ranking.ts) (pure, [8 tests](tests/token-ranking.test.mts)), [`lib/holdings.ts`](lib/holdings.ts), [`components/token-recommendations.tsx`](components/token-recommendations.tsx); Worker [`proxy/src/index.js`](proxy/src/index.js) `guardBatchRoute` ([tests](proxy/test/batch.test.mjs)). A live run on a real Seeker wallet's mainnet holdings (12 tokens: 4 SAFE, 6 CAUTION, 2 BLOCK) is in [`docs/seeker-verification-v1.4.0.txt`](docs/seeker-verification-v1.4.0.txt).

**CoinGecko attribution audit.** Every screen and panel that shows CoinGecko data renders *Powered by CoinGecko API* right next to it, worded and linked as the [attribution guide](https://brand.coingecko.com/resources/attribution-guide) asks (`coingecko.com/en/api/`, referral UTM). [`tests/attribution.test.mts`](tests/attribution.test.mts) fails the build if a data screen lacks it; the rate-alert notification names the source too.

A native Android app (Expo / React Native, **not** a WebView or PWA) for the **Solana Mobile × CoinGecko, Seeker Mobile Apps** track.
🆕 **Built from scratch on 2026-12-07**, after the 2026-12-01 cutoff, with `npx solana-mobile@latest create` (template `expo-web3js-minimal`).

DalloPay turns a phone into a crypto checkout, and the flow only works on a phone:

1. **Scan** a merchant QR code with the camera, or **tap** an NFC tag. The price is in **KRW or USD**.
2. **Check**: DalloPay converts it to SOL or USDC at the **live CoinGecko rate**. It also checks pool liquidity and slippage. You can grade any SPL token from SAFE to HIGH RISK before you buy ("Scan before you buy").
3. **Pay** with your own wallet through **Mobile Wallet Adapter** (`signAndSendTransactions`) on Solana **Devnet**. The order memo is recorded on-chain.

### ⚡ Pay-With-Anything + Rug-Pull Circuit Breaker

Customers can try to pay with **any SPL token**: BONK, WIF, SKR, JUP, or a memecoin that launched an hour ago. Before the wallet opens, the Worker pulls CoinGecko onchain data for that token in parallel (token, `/info`, `/pools`, `/top_holders`, edge-cached) and scores it 0–100 for **this payment size**:

| Signal | Source | Effect |
|---|---|---|
| Pool liquidity, and the slippage **this** bill would cause | `/pools` | thin liquidity −15/−35; slippage over 5 % is a hard block |
| 1 h and 24 h moves of the deepest pool | `/pools` | ±100 % in 24 h −35 (pump-and-dump); a crash of −40 % is a hard block |
| Pool age | `/pools` | under 72 h −15 |
| Mint / freeze authority, honeypot | `/info` | −25 / −20; a honeypot is a hard block |
| Top-10 holder share, holder count, GT score | `/top_holders`, `/info` | up to −15 / −10 / −10 |
| Last-hour sell flow | `/pools` | over 70 % sells −10 |
| Listed on CoinGecko | `/info` | +10 |

- **Score ≥ 60** → the payment goes ahead and the app shows the token amount (≈ N BONK).
- **Score < 60, a hard block, or no data** → **fail-closed**. The Pay button locks, and a **"Circuit Breaker tripped"** sheet lists the reasons with a one-tap **"Pay ₩12,000 with USDC"** safe route (or SOL). The merchant still gets paid; the customer never touches the rug.

Live `/guard` results on 2026-12-08 for an $8.50 bill:
- **ALLOW:** BONK 100, WIF 100, JUP 95, SKR 60.
- **BLOCK:**
  - Poppy (+858 % in 24 h, $69.5K, 16 h-old pool) scored 35.
  - SANTAHAT (+720 %) scored 35.
  - QBTC (−71 %, $15.6K) scored 35.
  - Minutes-old pump.fun pools with $0.8–2.7K liquidity scored 0–36.
- **Latency:** about 0.3 s on a cold check, which runs four CoinGecko calls in parallel, and 5–25 ms from the Worker's in-memory cache.

Since v1.2 an ALLOW verdict hands the token to the **exact-USDC settlement core** below (Jupiter ExactOut, mainnet dry-run). The token, its guard score, the Jupiter route and any re-route are written into the on-chain memo (`…|paywith=BONK|guard=100|jup=<in>:BONK->5.000000USDC|tier=STD` or `…|guard=BLOCK:POPPY->USDC`).

**Integration points** (also served at [`/api/policy`](https://dallopay-seeker-proxy.nanna5934.workers.dev/api/policy)):
- `GET /guard?mint=<mint>&amount_usd=<usd>`, used by the app.
- `GET /api/risk?network=solana&token_address=<mint>&amount_usd=<usd>` and `POST /api/guard {network, token_address, amount_usd, recipient?}`. These match the request and response shape of `dallopay-coingecko-agent` (`verdict`, `safety_score`, `blocks`), so an agent can call the phone's guard or stand in for it.
- `GUARD_AGENT_URL` (Worker var, optional): the Worker asks `dallopay-coingecko-agent`'s `/api/risk` for a second opinion with a 1.5 s timeout. Either side can block.
- Deep links: `dallopay://pay?…&paywith=<mint>` opens checkout with that token pre-selected. `dallopay://guard?mint=<mint>&amount_usd=12` opens the verdict screen.

Code: [`proxy/src/guard.js`](proxy/src/guard.js) holds the pure scorer, unit-tested in [`proxy/test/guard.test.mjs`](proxy/test/guard.test.mjs). [`lib/guard.ts`](lib/guard.ts), [`components/circuit-breaker.tsx`](components/circuit-breaker.tsx) and [`app/pay.tsx`](app/pay.tsx) are the app side.

### 🔔 Phone-only extras (v1.3): `.skr` names · notifications · POS feedback · Connect & Sign

**`.skr` and `.sol` names.** Type or scan a name instead of an address: the recipient field on the new **Send** screen, `dallopay://pay?to=seoulcoffee.skr…` and `solana:toly.sol?amount=…` QR codes and NFC tags all accept one. [`lib/domains.ts`](lib/domains.ts) resolves it on **Solana mainnet** from the phone:
- `.skr` and every other AllDomains TLD: the ANS name account is derived exactly like the official `@onsol/tldparser` (`sha256("ALT Name Service"+name)` PDAs under `ALTNSZ46…`), the owner is read from the `NameRecordHeader` with the expiry grace rule, and a domain wrapped as an NFT resolves to the NFT holder. Checked against `tldparser` 1.2.1 on four real names (`lorena.skr`, `poseid0n.skr`, `6293.skr`, `miester.poor`): same owners.
- `.sol`: the SNS registry owner (or the tokenized-name NFT holder).
- The checkout shows the name, the service and the resolved address, and the Pay button stays locked until the name resolves. An unknown or expired name blocks the payment. Tests: `npm test` (offline, from captured mainnet accounts; `LIVE=1` resolves live).

**Notifications** ([`lib/notify.ts`](lib/notify.ts)), all scheduled on the phone with `expo-notifications` (no push server, no token):
- *Payment confirmed* after Solana confirms the payment.
- *Payment received*: Merchant → **Wait for payment (POS)** puts a fresh Solana Pay reference in the QR / NFC tag and watches Devnet for it every 3 s; when the customer's transaction lands, the merchant's phone chimes, buzzes and notifies.
- *Target-rate alert*: Settings → pick SOL / USDC / SKR, KRW / USD, above / below, **Arm**. Checked on every 30 s price refresh while the app is open and by an `expo-background-task` job (Android WorkManager, about every 15 min) while it is closed. One-shot.
- **Tapping a rate alert opens Pay-With-Anything** (the last merchant you paid, or the demo café, with BONK pre-selected behind the Circuit Breaker). Settings → **Send test notification** does the same in one tap.

**POS feedback** ([`lib/feedback.ts`](lib/feedback.ts)): success haptic + rising chime when paid, error haptic + two low notes on a Circuit Breaker BLOCK, warning haptic + a soft tone and an **offline banner** when the connection drops (quotes pause, Pay is disabled, nothing can be signed). The sounds are synthesized for the app; Settings has a sound switch.

**Connect & Sign that never crashes** ([`components/wallet-help.tsx`](components/wallet-help.tsx)): Settings → **Connect & Sign** connects through MWA and signs a text message. The manifest declares the `solana-wallet` scheme under `<queries>` ([`plugins/with-mwa-queries.js`](plugins/with-mwa-queries.js)), so the app knows whether any MWA wallet is installed before it opens one. No wallet, a cancelled approval, a declined signature, a timeout or a closed session each get a plain explanation and a **Try again** (with Phantom / Solflare store links and the emulator `fakewallet` command when no wallet is installed). A root `ErrorBoundary` catches any render error with "Nothing was signed or sent".

### 🪪 Seeker chain core (v1.2): SGT VIP · Pay-With-Any-Token → exact USDC · Biometric gate

Every payment now runs this order, all on the phone:

```
SGT VIP tier ─▶ Circuit Breaker (score ≥ 60, fail-closed) ─▶ Jupiter ExactOut → exact USDC ─▶ Android BiometricPrompt ─▶ MWA signAndSendTransactions
```

**1. Seeker Genesis Token VIP gate (real mainnet RPC).** Home → *Verify Seeker ownership* signs a server-issued SIWS message with MWA. The Worker verifies the signature (key derived from the address) and reads the wallet's Token-2022 accounts on **Solana mainnet**. An SGT counts only if its mint's `TokenGroupMember` **and** `MetadataPointer` extensions both point at the SGT group `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`, which is the official `@solana-mobile/skr-genesis-token` rule. A verified holder gets an address-bound **VIP pass** (24 h):
- DalloPay fee **0 %** instead of **0.5 %**. The fee is a separate on-chain leg, so the merchant always receives the exact amount.
- **Priority settlement:** VIP transactions carry `SetComputeUnitPrice` 200,000 µlamports/CU, so they land first.
- If the Worker's mainnet RPC is throttled (public nodes block datacenter IPs), the Worker still verifies the **signature** and answers 503. The phone then reads the SGT itself from `api.mainnet-beta.solana.com` with the same rule ([`lib/sgt.ts`](lib/sgt.ts)), and the pass records `source: device`.
- *Look up any wallet* on Home is a read-only mainnet SGT check. It never grants VIP.

**2. Pay-With-Any-Token → exact USDC settlement** ([`proxy/src/settle.js`](proxy/src/settle.js), [`lib/settle.ts`](lib/settle.ts)). When the customer pays with SOL, BONK, JUP, WIF, SKR or any SPL / Token-2022 mint that passed the Circuit Breaker:
1. `GET /settle/quote` asks **Jupiter** (`lite-api.jup.ag/swap/v1/quote`, `swapMode=ExactOut`) how much of the token buys **exactly** the merchant's USDC plus the tier's fee.
2. `POST /settle/build` composes **one mainnet v0 transaction** with Jupiter's address lookup tables: compute budget (VIP priority) → Jupiter swap into the payer's USDC account → create the merchant's USDC ATA → `TransferChecked` of the **exact** USDC to the merchant with a **Solana Pay reference** key appended read-only → fee leg (standard tier only) → memo.
3. The Worker **dry-runs** that transaction on mainnet with `simulateTransaction` (`sigVerify:false`) and returns the merchant's simulated USDC delta. Measured on 2026-12-08: a 5 USDC bill paid with BONK gave **merchant +5.000000 USDC (`exact: true`)**, 150,645 CU, 1,128 bytes, route Whirlpool → Raydium CLMM. When the connected wallet holds no mainnet balance, the dry run uses a public holder of that token and says so (`simulatedAs: public_holder_dry_run`). Nothing is ever signed by the Worker.
4. The app ships on **Devnet**, where Jupiter has no liquidity, so the signed leg settles the merchant with the **exact devnet USDC amount**, tagged with the **same Solana Pay reference**. If the wallet has no devnet USDC it falls back to SOL and says so. After payment, *Verify payment by reference* finds the transaction with `getSignaturesForAddress(reference)`, which is how a Solana Pay merchant confirms it.

**3. Rug-Pull Circuit Breaker + Biometric gate.** A score under 60, a hard block, or no data is **fail-closed**: no swap is quoted, the Pay button locks and the USDC safe route is offered (above). After an ALLOW, `expo-local-authentication` shows the **Android BiometricPrompt** (fingerprint or face; the device PIN is allowed as a fallback). Only after it succeeds does Mobile Wallet Adapter open for the signature. A cancel or a failed match stops the payment before anything is signed. A device with no screen lock cannot show the prompt; the receipt then says *"no screen lock · wallet approval only"* rather than claiming a biometric check.

---

## Features

| | |
|---|---|
| 📷 **Camera QR scan** | `expo-camera` barcode scanner. It reads DalloPay requests (`dallopay://pay?...`), Solana Pay `solana:` URLs and bare token addresses |
| 📶 **NFC Tap-to-Pay** | A merchant writes a payment request to any NDEF sticker (`react-native-nfc-manager`). The customer taps the sticker, and an `NDEF_DISCOVERED` intent filter opens the app straight into checkout |
| 💱 **Live fiat → crypto quote** | CoinGecko Simple Price (KRW/USD ↔ SOL/USDC/SKR). The quote is locked for 30 seconds with a countdown and refreshes automatically |
| 🛡️ **Token safety score** | Combines several onchain checks into a 0–100 score with plain-language badges:<br>• mint and freeze authority<br>• honeypot flag<br>• share held by the top 10 holders, and holder count<br>• pool liquidity<br>• sell pressure (buys vs sells over 1 h and 24 h)<br>• sharp 24 h price drop<br>• GeckoTerminal (GT) trust score |
| 💧 **Slippage simulator** | Estimates price impact for your trade size against the deepest Solana pool (constant-product formula) |
| 🔐 **MWA payments** | `connect` → `signAndSendTransactions` → confirmation on Devnet. Pays with a SOL `SystemProgram.transfer` or a USDC `transferChecked` (creating the merchant's token account if needed), plus an SPL Memo |
| 🪪 **Seeker Genesis Token** | Sign-In With Solana (SIWS) through MWA `signIn`. The **server** verifies the signature and checks the wallet for a Seeker Genesis Token (SGT) with `@solana-mobile/skr-genesis-token` |
| 🏪 **Merchant mode** | Charge in ₩ or $ and get a QR code, an NFC tag or a link. "Pay it here" runs the full flow on a single device |
| 📈 **Home dashboard** | Wallet balance in ₩, live SOL/USDC/SKR rates with 24 h change, and payment history with **spend PnL**: what the coins you spent are worth now compared with checkout time |

---

## How the CoinGecko API is used

The app **never holds a CoinGecko key**. Every call goes through a small **Cloudflare Worker proxy** in `/proxy`. The key exists only as a Worker secret. The CoinGecko plan is set explicitly per deployment with `COINGECKO_PLAN`:
- The default, `analyst`, uses `pro-api.coingecko.com` with `x-cg-pro-api-key` and the Analyst-only `/top_holders`.
- `demo` uses `api.coingecko.com` with `x-cg-demo-api-key`.

There is **no runtime fallback** between plans. If the configured key is missing or rejected, the proxy returns that error and the Circuit Breaker treats it as a **BLOCK**; it never silently switches to a free endpoint.

> **Hosted proxy status (2026-12-08):** runs `COINGECKO_PLAN = "demo"` on a Demo key, because the Analyst key has not been issued yet. On this plan the scorer uses the `/info` holder distribution instead of `/top_holders`. To switch, run `npx wrangler secret put COINGECKO_API_KEY` with the Analyst key, delete the `COINGECKO_PLAN` line in `proxy/wrangler.toml`, then `npx wrangler deploy`. `node proxy/test/siws-e2e.mjs` then checks `pro-api /ping` and `/top_holders` for 200.

```
 Android app (APK)                    Cloudflare Worker (proxy/)                 CoinGecko
 ─────────────────                    ──────────────────────────                 ─────────
 fetch(PROXY/cg/simple/price?…)  ──▶  path allow-list (regex per route)
                                      query-param allow-list
                                      edge cache (20 s – 5 min per route)  ──▶  pro-api.coingecko.com/api/v3
                                      + header x-cg-pro-api-key (secret)   ◀──
                                 ◀──  JSON (+ x-powered-by: CoinGecko API)
```

The proxy is deployed at `https://dallopay-seeker-proxy.nanna5934.workers.dev` ([`/health`](https://dallopay-seeker-proxy.nanna5934.workers.dev/health)). Paths that are not on the allow-list return `403`.

| Endpoint (via `/cg/…`) | Where it is used | What it provides |
|---|---|---|
| `GET /simple/price?ids=solana,usd-coin,seeker&vs_currencies=krw,usd&include_24hr_change=true` | Home, Pay, Merchant | KRW/USD ↔ SOL/USDC conversion, live rates, spend PnL |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Token Check | Mint and freeze authority, honeypot flag, holder count and distribution, GT score |
| `GET /onchain/networks/solana/tokens/{mint}` | Token Check | Price, market cap or FDV |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Token Check, Pay | Top Solana pools: reserves, 24 h volume, buys vs sells over 1 h and 24 h, price change. Feeds the slippage and sell-pressure badges |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Token Check | Share held by the top 10 holders (falls back to the `/info` distribution) |
| `GET /onchain/simple/networks/solana/token_price/{mint}` | Client helper | USD price of any SPL token |
| `GET /onchain/networks/solana/new_pools` | Pay | The newest Solana launch, offered as a live "🔥" pay-with token for the Circuit Breaker |
| Circuit Breaker (`/guard`) | Pay, `dallopay://guard` | Calls the 4 token endpoints above in parallel, server-side |

**Attribution: Powered by CoinGecko API ([https://www.coingecko.com/en/api](https://www.coingecko.com/en/api)).** Every screen that shows CoinGecko prices or safety scores carries a "Powered by CoinGecko API" link at the bottom of that data: Home (rates, payments), Pay, the Circuit Breaker sheet, `dallopay://guard`, Token Check, Merchant, Send and Settings (rate alert). The Home footer and the **Settings & About** screen (gear icon on Home) show it together with the full URL. Proxy responses carry `x-powered-by: CoinGecko API (https://www.coingecko.com/en/api)`.

Code: [`lib/coingecko.ts`](lib/coingecko.ts) is the client, [`lib/safety.ts`](lib/safety.ts) does the scoring and [`proxy/src/index.js`](proxy/src/index.js) is the Worker.

## How Solana Mobile is used

- **Template:** created with `npx solana-mobile@latest create dallopay-seeker-mobile -t expo-web3js-minimal`. The official Solana Mobile agent skills are in `.agents/skills`.
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-web3js`):
  - `connect()` opens the installed wallet: Seeker Wallet, Phantom, Solflare or the MWA **fakewallet**.
  - `signAndSendTransactions()` sends a v0 transaction with the transfer and memo ([`lib/pay.ts`](lib/pay.ts), [`app/pay.tsx`](app/pay.tsx)).
  - `signIn()` handles the Seeker Genesis Token check. The identity URI is `https://dallopay.app`.
- **Seeker Genesis Token**, following the official `seeker-genesis-token` skill:
  1. `POST /seeker/nonce`: the Worker issues the full sign-in payload. It is HMAC-signed, `chainId` is fixed to `solana:mainnet`, and it expires after 5 minutes.
  2. The app calls MWA `signIn({...payload, address})`.
  3. `POST /seeker/verify`: the Worker checks the HMAC and the expiry. It then runs `verifySignIn` with the public key **derived from the address**, never taken from the request. Finally it calls `getSeekerGenesisTokens()` on mainnet (`SOLANA_MAINNET_RPC_URL` first, then public fallbacks). If every RPC fails, it returns 503 rather than "not a Seeker", and the phone reads the SGT from mainnet itself ([`lib/sgt.ts`](lib/sgt.ts)). A verified holder gets the **SGT VIP** tier: 0 % fee and priority settlement.
- **Seeker detection:** a "Seeker" chip appears when `Platform.constants` reports Solana Mobile hardware. This is only a UI hint; entitlement is decided on the server.
- **SKR:** the live SKR price is on Home, and SKR (`SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`) is one tap away in Token Check.
- **Camera and NFC:** `expo-camera` scans QR codes, and `react-native-nfc-manager` reads and writes NDEF URI records. A config plugin ([`plugins/with-nfc-tap-to-pay.js`](plugins/with-nfc-tap-to-pay.js)) corrects the `android.nfc.action.NDEF_DISCOVERED` intent filter so that tapping a tag opens checkout.
- **dApp Store package:** [`publishing/`](publishing/) holds the listing ([`config.yaml`](publishing/config.yaml)), a 512×512 opaque icon, a 1200×600 banner, four 1080×2400 screenshots, and the [Privacy Policy](docs/privacy-policy.md) and [Terms of Use](docs/terms.md) URLs; `node publishing/check.mjs` checks them against the store's limits. The portal submission itself needs the owner's KYC and publisher wallet, and a release upload key (see [publishing/README.md](publishing/README.md)).
- **dApp Store readiness:** `app.json` sets:
  - package `app.dallopay.seeker` with `versionCode` 5 (v1.4.0)
  - adaptive and monochrome icons, plus a 512 px store icon (`assets/images/store-icon-512.png`)
  - a dark splash screen and the app description
  - camera and NFC permission strings

## Setup

Requires Node 20+, JDK 17 and the Android SDK. You can also just install the APK.

```bash
git clone https://github.com/Xx1132/dallopay-seeker-mobile && cd dallopay-seeker-mobile
npm install
cp .env.example .env            # only EXPO_PUBLIC_PROXY_URL; no secrets
npx expo prebuild -p android
cd android && ./gradlew assembleRelease   # -> app/build/outputs/apk/release/app-release.apk
```

### Proxy (Cloudflare Worker)

```bash
cd proxy && npm install
npx wrangler secret put COINGECKO_API_KEY        # CoinGecko Analyst key (pro-api); a Demo key needs COINGECKO_PLAN="demo"
npx wrangler secret put SIWS_SECRET              # any random string of 32+ bytes
npx wrangler secret put SOLANA_MAINNET_RPC_URL   # e.g. Helius,QuickNode (comma-separated = fallback order)
npx wrangler deploy
npm test                                                             # Circuit Breaker unit tests
PROXY_URL=https://<your-worker>.workers.dev node test/siws-e2e.mjs   # end-to-end checks (SIWS, SGT, guard)
```

**Seeker Genesis Token RPC.** The verifier tries `SOLANA_MAINNET_RPC_URL` first (one URL or a comma-separated list), then a chain of keyless public nodes (`api.mainnet-beta.solana.com`, `api.mainnet.solana.com`, PublicNode, OMNIA), each with an 8 s timeout. Tested from a Worker on 2026-12-08, every keyless public node refused Cloudflare egress (403 "IP blocked", 429, or "chain not on free plan"). So the live SGT lookup needs a free dedicated endpoint, e.g. `https://mainnet.helius-rpc.com/?api-key=<free key>`. Until one is set, `/seeker/verify` still checks the SIWS signature and returns `503 {verified:true, error:"rpc_unavailable"}`, so an RPC outage is never reported as "not a Seeker owner".

`.env.example` and `proxy/.dev.vars.example` contain **no keys**. `.env`, `.dev.vars` and keystore files are gitignored.

### Try the full flow on an emulator (no Seeker needed)

```bash
npx solana-mobile@latest emulator start
npx solana-mobile@latest device install fakewallet     # official MWA test wallet
adb install dallopay-seeker.apk
```

1. **Home**: tap Connect Wallet and approve in fakewallet, then tap **Airdrop 1 SOL**.
2. **Scan & Pay**: tap **Demo ₩4,500** to load a request priced in won.
3. **Pay**: check the live quote and slippage, tap **Pay**, and approve in the wallet. Once the transaction confirms on Devnet you get an Explorer link.
   - **Circuit Breaker:** under *Pay with anything*, tap **BONK** to see an ALLOW. Tap the **🔥 newest launch** to see a BLOCK, then tap **Pay with USDC** (or SOL) in the sheet.
4. **Token Check**: tap BONK, JUP, WIF or SKR to see the safety grade, badges, pools, holders and slippage simulator.
5. **Merchant**: enter ₩12,000 to create a QR code and NFC tag, then tap **Pay it here**.
6. **Send**: Home → *Send to name.skr / .sol* → tap `lorena.skr`; the mainnet owner appears before *Review*.
7. **Settings** (gear on Home): *Send test notification*, then tap the notification → Pay-With-Anything opens. *Connect & Sign* signs a text message through fakewallet.
8. **POS**: Merchant → *Wait for payment (POS)*, then pay that QR from another phone (or *Pay it here*): chime + notification.

## Architecture

```
app/(tabs)/index.tsx     Home: wallet, SGT verify, live rates, payments + spend PnL
app/(tabs)/scan.tsx      Camera QR + NFC tap + demo/paste
app/(tabs)/check.tsx     "Scan before you buy" safety report
app/(tabs)/merchant.tsx  Fiat-priced QR / NFC tag generator
app/pay.tsx              Live quote → Circuit Breaker → MWA signAndSendTransactions → confirm
app/guard.tsx            dallopay://guard deep-link verdict screen
app/settings.tsx         Settings & About: notifications, rate alert, Connect & Sign, attribution, proxy status
app/send.tsx             Send to an address or a name.skr / name.sol (resolved on mainnet)
components/circuit-breaker.tsx  verdict panel + fail-closed block sheet with the USDC safe route
lib/guard.ts             guard client (client-side fail-closed too)
lib/coingecko.ts         proxy client (no key)
lib/safety.ts            pure scoring + price-impact math
lib/payment-request.ts   dallopay:// and solana: parsing/building
lib/pay.ts               SOL / USDC transfer + memo tx builder
lib/nfc.ts               NDEF read/write
lib/domains.ts           .skr (AllDomains ANS) and .sol (SNS) resolution on mainnet, no SDK
lib/notify.ts            local notifications, rate alert, Pay-With-Anything routes
lib/rate-alert-task.ts   expo-background-task job (~15 min) for the rate alert
lib/feedback.ts          POS haptics + chimes
components/wallet-help.tsx  MWA error explanations, wallet detection
publishing/              Solana dApp Store listing, media, checker
hooks/use-seeker.ts      SIWS + server-side SGT verification
proxy/                   Cloudflare Worker: CoinGecko proxy + Circuit Breaker + SIWS/SGT verifier
proxy/src/guard.js       pure 0-100 scorer (ALLOW >= 60, fail-closed)
```

## What was built from 1 Dec onwards

**Before 1 December (not part of this submission).** DalloPay already existed as **dallopay.com**, a web
service for non-custodial stablecoin payment links (a Cloudflare Worker with its own database, wallets and
payment flows), plus a separate DalloPay Android app and the `dallopay-mcp` server. Their code lives in
other repositories. **No code from them is in this repository.** What this project reuses from them is the
name, the logo and the product idea (fiat-priced payment requests).

**From 1 December (everything in this repository).** The repository, the native app, the Worker proxy and
every APK were created for this hackathon. The first commit is `77a24f6`, 2026-12-08 00:15 KST
(2026-12-07 15:15 UTC), generated with `npx solana-mobile@latest create -t expo-web3js-minimal`.

| Release | Date (KST) | Built |
|---|---|---|
| v1.0.0 | 2026-12-08 | QR + NFC tap-to-pay priced in KRW/USD, live CoinGecko quote, token safety check, MWA payments on Devnet, SIWS + SGT check, CoinGecko proxy Worker |
| v1.1.0 | 2026-12-08 | Pay-With-Anything + fail-closed Rug-Pull Circuit Breaker (`/guard`) |
| v1.2.0 | 2026-12-08 | SGT VIP tier, Jupiter ExactOut → exact USDC (mainnet dry-run), Solana Pay reference, BiometricPrompt before MWA |
| v1.3.0 | 2026-12-08 | `.skr` / `.sol` names, notifications (payment, POS, rate alert, background check), POS haptics + sounds, offline banner, crash-proof Connect & Sign, dApp Store package, whole-APK key scan |
| v1.4.0 | 2026-12-12 | Best way to pay: the wallet's tokens scanned and ranked SAFE / CAUTION / BLOCK per bill with one Recommended, `POST /guard/batch`, CoinGecko attribution audit (test), live Seeker checks script, v1.4 film |

Also built in December, outside this repo: [`dallopay-coingecko-agent`](https://github.com/Xx1132/dallopay-coingecko-agent)
(the AI Agents track entry), whose `/api/risk` the proxy can ask for a second opinion.

## Security

- The CoinGecko key exists only as a Cloudflare Worker secret. The APK contains nothing but the public proxy URL. CI unzips the whole release APK and string-scans every file (Hermes bytecode, dex, resources) for a `CG-…` key, the `x-cg-pro-api-key` / `x-cg-demo-api-key` headers, the `pro-api.coingecko.com` / `api.coingecko.com` hosts and the secret's name ([`scripts/scan-apk-secrets.sh`](scripts/scan-apk-secrets.sh)). Result for v1.4.0: [`docs/apk-scan-v1.4.0.txt`](docs/apk-scan-v1.4.0.txt) (v1.3.0: [`docs/apk-scan-v1.3.0.txt`](docs/apk-scan-v1.3.0.txt)).
- The proxy accepts only allow-listed paths and query parameters, and its edge cache protects the API rate limit.
- SIWS payloads are issued by the server and HMAC-signed, and the verifying key is derived from the address. Signatures from other keys and tampered payloads are rejected, as tested in [`proxy/test/siws-e2e.mjs`](proxy/test/siws-e2e.mjs).
- All payments run on **Devnet**.

## License

MIT

## Build & verification log

- **Release APK**: built by GitHub Actions ([`android-release.yml`](.github/workflows/android-release.yml)) from tag `v1.1.0` (earlier: `v1.0.0`). The workflow runs `tsc`, `expo lint`, `expo prebuild` and `gradlew assembleRelease` (arm64-v8a, armeabi-v7a, x86_64), then checks that the bundle has no CoinGecko key header. The full Gradle log (`build-release.log`, `BUILD SUCCESSFUL`) is attached to the Release.
- **Circuit Breaker**:
  - `npm test` in `proxy/` runs 7 unit tests: ALLOW, BLOCK + USDC route, fail-closed on missing data, honeypot, price-impact breaker, stablecoin peg, and JSON parsing. All pass.
  - The live e2e run (2026-12-08) passes `/guard` BONK → ALLOW 100 (cold 359 ms, warm 5 ms), out-of-range amount → 400, unknown mint → BLOCK + USDC, agent-compatible `POST /api/guard` → 200, and `/api/policy` → 200.
- **Seeker Genesis Token RPC**: `/health?deep=1` probes every RPC in the chain and reports host only. On 2026-12-08, Solana Labs returned 403, OMNIA returned 429, and PublicNode answered `getSlot` with 200 but rate-limited the token-account lookup with 429. So `/seeker/verify` still returns `503 rpc_unavailable` until a dedicated `SOLANA_MAINNET_RPC_URL` (Helius, QuickNode, …) is set.
- **Proxy**: `/health` returns `coingecko.ok: true`. Paths outside the allow-list return `403`. `node proxy/test/siws-e2e.mjs` confirms that the server accepts a valid SIWS signature and rejects wrong-key signatures, replays and tampered payloads.
- **On device**: the release APK installs and runs on an Android 15 emulator. Live CoinGecko rates, Token Check, the fiat→SOL quote and the camera scanner were all exercised; the screenshots above come from that run. `Connect Wallet` opens the MWA fakewallet (`com.solana.mobilewalletadapter.fakewallet`).

<details>
<summary><b>Previous versions</b>: v1.3 film, deck, v1.2 film, 90-second film, v1.1 film, earlier screenshots</summary>

**▶️ Demo video v1.3 (2:48, real Android 14 emulator, English narration + subtitles):** **[`docs/demo-video-v1.3.mp4`](docs/demo-video-v1.3.mp4)** (subtitles [`docs/demo-video-v1.3.srt`](docs/demo-video-v1.3.srt)). The v1.3.0 release APK on an emulator in GitHub Actions, driven by Maestro with the official MWA fakewallet: Mobile Wallet Adapter connect and message signing, a test notification that opens Pay-With-Anything, a token launched minutes ago blocked by the Rug-Pull Circuit Breaker, paying `lorena.skr`, an NFC payment link that cold-starts the app, the merchant QR with POS waiting, and the offline banner. How it was made and what it does not show: [video/v1.3](video/v1.3/README.md).

**📑 Deck (10 slides, dallopay.com look):** [`docs/deck/dallopay-seeker-v1.3-deck.pdf`](docs/deck/dallopay-seeker-v1.3-deck.pdf) · slides as images in [`docs/deck/slides/`](docs/deck/slides) · source [`docs/deck/deck.html`](docs/deck/deck.html)

**▶️ Demo video v1.2 (2:55, 1080p, English narration + subtitles):** **[demo-video.mp4](https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.2.0/demo-video.mp4)**. It walks through the Seeker chain core with live data captured on 2026-12-08: mainnet SGT read, `/guard` ALLOW vs BLOCK, the Jupiter ExactOut quote and the mainnet `simulateTransaction` (merchant +5.000000 USDC exact). Scene labels say which scenes are live data, code paths or illustrations.

**▶️ 90-second demo (1920×1080, 60 fps, English narration + subtitles):** [`docs/demo-video-v1.2-90s.mp4`](docs/demo-video-v1.2-90s.mp4) (subtitles [`docs/demo-video-v1.2-90s.srt`](docs/demo-video-v1.2-90s.srt)). Recorded on the 390×844 web preview of the app: a ₩12,000 fiat-priced QR + NFC tag, BONK passing the Rug-Pull Circuit Breaker (100/100) with the Jupiter ExactOut mainnet dry-run (merchant gets exact USDC), the newest launch blocked fail-closed (20/100) with the safe USDC route. The web preview stands in a throwaway devnet key for Mobile Wallet Adapter (see [video/demo-90s](video/demo-90s/kit/README.md)); no payment is signed in the film.

**▶️ Earlier demo video v1.1 (2:37):** **[seeker-demo.mp4](https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.1.0/seeker-demo.mp4)** (also in [`docs/seeker-demo.mp4`](docs/seeker-demo.mp4)). Scenes come in three kinds, and each one is labelled on screen:
- *REAL APK SCREEN*: captures of the release APK running on an Android emulator.
- *MOCKUP OF v1.1 UI · LIVE /guard DATA*: the Pay-With-Anything and Circuit Breaker scenes, drawn from the v1.1 screens. Every number in them comes from the live `/guard` endpoint on 2026-12-08: BONK 100 → ALLOW, Poppy 35 → BLOCK.
- *ILLUSTRATED FLOW*: wallet approval, airdrop, merchant QR and payment success.

The 8 GB build host could not run the emulator and a wallet at the same time to record them.

Earlier screenshots (v1.0 APK on an Android 15 emulator):

| Home | Scan & Pay | Pay | Token Check |
|---|---|---|---|
| ![home](docs/screenshots/home.png) | ![scan](docs/screenshots/scan.png) | ![pay](docs/screenshots/pay.png) | ![check](docs/screenshots/check.png) |

</details>
