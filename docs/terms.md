# DalloPay Seeker: Terms of Use

Effective 2026-12-08 · applies to the Android app `app.dallopay.seeker` and its proxy.

1. **What the app is.** DalloPay Seeker is open-source software (MIT licence) that helps you build, check
   and sign Solana payments with your own wallet through Mobile Wallet Adapter. It is a hackathon build:
   payments are sent on **Solana Devnet**, and the mainnet Jupiter route is a read-only dry-run
   (`simulateTransaction`); no mainnet funds are moved by the app.
2. **Non-custodial.** You keep your keys. The app and its proxy never hold, receive or control your
   funds, and cannot reverse, cancel or refund a transaction. Every transaction is approved by you in your
   wallet app.
3. **Your checks.** Before you sign, check the recipient address (including the address a `.skr` or
   `.sol` name resolved to), the amount and the network. Names are resolved from public Solana programs
   (AllDomains, SNS) at the moment you pay; their owners can change.
4. **Data and scores are information, not advice.** Prices, pool data and token information come from
   the CoinGecko API. The Safety Score and the Rug-Pull Circuit Breaker are automated heuristics. They can
   be wrong or unavailable (the app then blocks the payment), and they are not financial or investment
   advice. Data provided by CoinGecko: <https://www.coingecko.com/en/api>.
5. **No warranty.** The software is provided "as is", without warranty of any kind, as stated in the
   [MIT licence](../LICENSE). To the extent the law allows, the authors are not liable for any loss arising
   from its use, including lost funds, failed or delayed transactions, or third-party services (wallets,
   RPC nodes, Jupiter, CoinGecko, Cloudflare) being unavailable.
6. **Acceptable use.** Do not use the app for unlawful payments, to defraud others, or to overload the
   proxy. The proxy may rate-limit or refuse requests.
7. **Changes.** These terms may change; every version is in this file's history.

Contact: <https://github.com/Xx1132/dallopay-seeker-mobile/issues>
