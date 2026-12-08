# DalloPay Seeker: Privacy Policy

Effective 2026-12-08 · applies to the Android app `app.dallopay.seeker` (v1.3.0 and later) and its proxy
`dallopay-seeker-proxy.nanna5934.workers.dev`.

DalloPay Seeker is a non-custodial payment app. It never holds your keys or funds, has no user accounts,
and contains no analytics, advertising or tracking SDKs.

## What stays on your phone

Stored only in the app's private storage on the device, and deleted when you uninstall the app:

- your payment history (merchant address, label, amount, asset, transaction signature, time);
- your Seeker Genesis Token VIP pass (wallet address, SGT mint, time of the check);
- your target-rate alert and the sound setting.

Camera frames (QR scanning), NFC tag contents and biometric checks are processed on the device and are
never uploaded. Biometric data is handled by Android; the app only receives "passed" or "failed".

## What leaves your phone, and why

| Sent to | What | Why |
|---|---|---|
| DalloPay proxy (Cloudflare Worker) | token mint addresses, a payment amount in USD, public wallet addresses, signed sign-in messages | live prices and safety scores from the CoinGecko API, the Rug-Pull Circuit Breaker, the Jupiter settlement dry-run, and the Seeker Genesis Token check |
| Solana RPC nodes (devnet, and mainnet `api.mainnet-beta.solana.com`) | public addresses, signed transactions, `.skr` / `.sol` names as account lookups | balances, sending your payment, reading the Seeker Genesis Token and resolving names |
| Your wallet app (Mobile Wallet Adapter) | the transaction or message to sign | you approve every signature in the wallet |
| Google Play (only if you tap "Get Phantom" / "Get Solflare") | nothing from DalloPay | opens the store page |

Everything recorded on a blockchain (addresses, amounts, memos, Solana Pay references) is public by the
nature of Solana and cannot be deleted by anyone.

The proxy keeps no database. It caches public market data for up to 5 minutes and does not store your
requests. Cloudflare, which runs it, may keep standard request logs (IP address, time, path) under its
own policy: <https://www.cloudflare.com/privacypolicy/>. CoinGecko receives requests from the proxy only,
never from your phone or with your IP address.

## Notifications

Notifications are scheduled on the phone (Android local notifications). There is no push server, push
token or account. You can turn them off in Android settings at any time.

## Children

The app is not directed at children under 13 and collects no personal data from anyone.

## Contact and changes

Questions: open an issue at <https://github.com/Xx1132/dallopay-seeker-mobile/issues>. Changes to this
policy are committed to this file, so its history shows every version.
