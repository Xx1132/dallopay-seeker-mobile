# DalloPay Seeker: Superteam Earn submission (copy-paste)

Each section below matches one field of the Superteam Earn form for the **Solana Mobile × CoinGecko, Seeker Mobile Apps** track. Copy the text under the heading as it is. Every claim links to the code or a dated record in this repository. The longer write-up, with the history of every release, is [`docs/superteam-submission.md`](docs/superteam-submission.md).

---

## ① One-liner

DalloPay Seeker is a non-custodial NFC and QR stablecoin checkout for Solana Seeker: tap a tag or scan a merchant QR priced in ₩ or $, see the live CoinGecko rate and a rug-pull safety score for this exact bill, and pay from your own wallet through Mobile Wallet Adapter; v1.4.0 ranks every token in your wallet SAFE / CAUTION / BLOCK before you pay.

---

## ② CoinGecko Data Integration

CoinGecko data is the decision engine of the checkout, not a price ticker. Every call goes through our Cloudflare Worker ([`proxy/src/index.js`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/proxy/src/index.js)): path and query allow-lists, a 20 s – 5 min edge cache per route, and the key held only as a Worker secret. The v1.4.0 APK was string-scanned in CI and again after download: 0 CoinGecko keys, key headers or direct API hosts ([scan record](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/apk-scan-v1.4.0.txt)).

| CoinGecko endpoint | What it decides in the app |
|---|---|
| `GET /simple/price` (SOL, USDC, SKR in KRW and USD, 24 h change) | Converts a ₩/$ bill to SOL or USDC at checkout with a 30-second quote lock; Home rates, spend PnL (what the coins you spent are worth now) and SKR target-rate alerts that also run in the background |
| `GET /onchain/networks/solana/tokens/{mint}`, `/info`, `/pools` | **Rug-Pull Circuit Breaker**: fetched in parallel server-side and scored 0–100 **for this payment size**: liquidity and the slippage this bill would cause, 1 h / 24 h moves (pump-and-dump, crash), pool age, mint and freeze authority, honeypot flag, holder count and distribution, GT score, last-hour sell flow, +10 if listed on CoinGecko. Score < 60, a hard block or missing data is **fail-closed**: Pay locks before the wallet opens and a one-tap "Pay ₩12,000 with USDC" safe route is offered |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top-10 holder share on the Analyst plan; the hosted proxy currently runs a Demo key, so the scorer uses `/info`'s holder distribution and says so in `/health` |
| `GET /onchain/networks/solana/new_pools` | The newest Solana launch, offered as a live "🔥" pay-with token so anyone can watch the breaker block a minutes-old pool |

**New in v1.4: Best way to pay.** After Mobile Wallet Adapter connects, checkout reads every SPL token the wallet holds, guards all of them for this bill and lists them SAFE / CAUTION / BLOCK with the estimated token amount and swap cost; the safest token the wallet can cover is marked Recommended. Live on a real Seeker wallet's mainnet holdings (2026-12-12, $10 bill): 12 tokens → 4 SAFE, 6 CAUTION, 2 BLOCK ([record](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/seeker-verification-v1.4.0.txt)). The hosted Worker answers the whole wallet in one `POST /guard/batch` request (live since 2026-12-12: BONK, USDC and SKR for a $10 bill in 0.44 s); parallel `GET /guard` calls stay as the app's fallback (12 tokens in 975 ms in that record, taken before the batch route went live).

**Live results.** `/guard` for an $8.50 bill on 2026-12-08: BONK 100, WIF 100, JUP 95, SKR 60 → ALLOW; Poppy (+858 % in 24 h, 16 h-old pool) 35, QBTC (−71 %) 35, minutes-old pump.fun pools 0–36 → BLOCK. Cold check about 0.3 s (four CoinGecko calls in parallel), warm 5–25 ms. Try it: https://dallopay-seeker-proxy.nanna5934.workers.dev/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263&amount_usd=9

**Attribution.** "Powered by CoinGecko API", worded and linked as CoinGecko's attribution guide asks (`coingecko.com/en/api/` with a referral UTM), sits next to every price, pool and safety score in the app; [`tests/attribution.test.mts`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/tests/attribution.test.mts) fails the build if a data screen lacks it, and the rate-alert notification names the source too.

---

## ③ Seeker Hardware & NFC Experience

The flow only works on a phone: camera, NFC, the wallet and the Seeker's own token.

- **NFC Tap-to-Pay.** A merchant writes a ₩/$-priced payment request to any NDEF sticker from Merchant mode ([`lib/nfc.ts`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/lib/nfc.ts)). A customer taps it and an `android.nfc.action.NDEF_DISCOVERED` intent filter (fixed by a config plugin) cold-starts the app straight into checkout. Merchant → *Wait for payment (POS)* watches the order's Solana Pay reference and chimes, buzzes and notifies when the payment lands.
- **Camera QR.** `expo-camera` reads DalloPay requests, Solana Pay `solana:` URLs and bare token addresses.
- **Seeker Genesis Token VIP.** Sign-In With Solana through MWA `signIn()` on a server-issued, HMAC-signed payload; the Worker verifies the signature with the key derived from the address, then checks Token-2022 accounts on mainnet with the official rule (`TokenGroupMember` + `MetadataPointer` → SGT group `GT22s8…`). Holders pay a **0 % DalloPay fee with priority settlement** (standard 0.5 %, charged as a separate leg so the merchant always gets the exact amount). If the Worker's RPC is throttled, the phone reads the SGT from mainnet itself ([`lib/sgt.ts`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/lib/sgt.ts)). Live: a real holder → 1 SGT, a non-holder → 0.
- **SKR.** Pay with SKR behind the Circuit Breaker (live: ALLOW 60/100 for a $10 bill, graded CAUTION), the live SKR price on Home, SKR target-rate alerts, and pay a **`name.skr`** recipient: AllDomains names resolve on Solana mainnet before anything is signed (live: `lorena.skr` → `CFqK…NLR4`).
- **Phone-native safety.** Android BiometricPrompt runs before every Mobile Wallet Adapter `signAndSendTransactions`; a cancel stops the payment before anything is signed. Haptics and chimes for paid / blocked / offline, an offline banner that disables Pay, and a Connect & Sign path that explains a missing wallet, a cancel, a decline or a timeout instead of crashing.
- **Native, not a WebView.** Created with `npx solana-mobile@latest create` (template `expo-web3js-minimal`), Expo / React Native, no WebView, PWA or Trusted Web Activity anywhere.

**How it was tested.** The v1.4.0 release APK ran on an Android 14 emulator in GitHub Actions with the official MWA fakewallet (the demo film). The emulator has no NFC radio or camera target, so the film delivers the same `NDEF_DISCOVERED` / payment-link intent a tag sends; the SGT, SKR and `.skr` checks ran live against Solana mainnet. No physical Seeker device was used.

---

## ④ Solana dApp Store Readiness

- **Package:** `app.dallopay.seeker`, version `1.4.0`, versionCode `5`, adaptive and monochrome icons, camera and NFC permission strings ([`app.json`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/app.json)).
- **Listing:** [`publishing/config.yaml`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/publishing/config.yaml) holds every value the store asks for (name, short and long description, URLs, testing notes, release file) with a 512×512 opaque icon, a 1200×600 banner and five 1080×2400 screenshots captured from the v1.4.0 and v1.3.0 release APKs on the Android 14 emulator. [`publishing/README.md`](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/publishing/README.md) maps each field to its Publisher Portal step.
- **Checked:** `node publishing/check.mjs` passes every published portal limit (name ≤ 25 chars, short description ≤ 50, icon size and opaque background, banner size, 4–8 screenshots of one size under 3 MB, HTTPS Privacy Policy and Terms URLs).
- **Policies:** [Privacy Policy](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/privacy-policy.md) · [Terms of Use](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/terms.md) · MIT license.
- **Release pipeline:** GitHub Actions builds the APK from the tag (`tsc`, `expo lint`, tests, `gradlew assembleRelease` for arm64-v8a, armeabi-v7a and x86_64), scans the whole APK for keys, runs a launch smoke test on an Android 14 emulator, and only then publishes the release.
- **What remains for the publisher:** the portal submission needs the publisher's account, KYC, a publisher wallet (which mints the App NFT) and the release upload key. Until that key is added as a CI secret, the v1.4.0 APK is signed with Expo's debug key ([scan record](https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/apk-scan-v1.4.0.txt)); a re-signed build from the same tag is the only change needed.

---

## ⑤ Demo Video & v1.4.0 APK Links

| | |
|---|---|
| **Demo video (2:55, real Android 14 emulator, v1.4.0 release APK, English narration)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.mp4 · subtitles https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/demo-video.srt |
| **v1.4.0 APK (direct download)** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/dallopay-seeker.apk · sha256 `27344d0b1e9cbb1c14462e29470b3962e4cbb097112d6ed748784f32d7c4b12a` |
| **APK checks** | Key scan: https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/apk-scan-v1.4.0.txt · launch smoke test: https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/launch-smoke.txt |
| **Release page** | https://github.com/Xx1132/dallopay-seeker-mobile/releases/tag/v1.4.0 |
| **Live Seeker checks (2026-12-12)** | https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/seeker-verification-v1.4.0.txt |
| **dApp Store config** | https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/publishing/config.yaml |
| **GitHub repository** | https://github.com/Xx1132/dallopay-seeker-mobile |
| **Proxy health (CoinGecko status)** | https://dallopay-seeker-proxy.nanna5934.workers.dev/health |

Install on an emulator: `npx solana-mobile@latest emulator start`, `npx solana-mobile@latest device install fakewallet`, `adb install dallopay-seeker.apk`; all payments run on Solana Devnet. Step-by-step: [README › Try the full flow on an emulator](https://github.com/Xx1132/dallopay-seeker-mobile#try-the-full-flow-on-an-emulator-no-seeker-needed).
