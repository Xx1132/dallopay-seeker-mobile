# Solana dApp Store submission package

Everything the store asks for, in one folder. `node publishing/check.mjs` checks it against the store's
published limits (all pass for v1.3.0).

| File | Store requirement | Status |
|---|---|---|
| [`config.yaml`](config.yaml) | name, descriptions, URLs, testing notes, release file | name 15/25 chars, short description 46/50 |
| [`media/icon-512.png`](media/icon-512.png) | 512×512, opaque background | ✓ no alpha channel |
| [`media/banner-1200x600.png`](media/banner-1200x600.png) | 1200×600 | ✓ |
| `media/screenshot-1-home.png` … `-4-merchant.png` | 4–8, one size, < 3 MB, ≥ 1080 px recommended | ✓ 4 × 1080×2400 portrait: home after MWA connect, a new launch blocked by the Circuit Breaker, paying `lorena.skr`, the merchant QR with POS waiting. Captured from the v1.3.0 release APK on the Android 14 emulator in the demo recording run (GitHub Actions). |
| [Privacy Policy](../docs/privacy-policy.md) | public HTTPS link | `https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/privacy-policy.md` |
| [Terms of Use](../docs/terms.md) | public HTTPS link | `https://github.com/Xx1132/dallopay-seeker-mobile/blob/main/docs/terms.md` |
| Release APK | signed release build with arm64-v8a, ≤ 2 GB | `https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.4.0/dallopay-seeker.apk`, built by GitHub Actions, signed with the DalloPay upload key (`CN=DalloPay Seeker`, SHA-256 `2420bb75…`) ✓ |

## How the values go in

The store now takes new apps through the **Publisher Portal** and later releases through the `dapp-store`
CLI (docs.solanamobile.com: *Submit a new app*, *Listing page guidelines*, *dApp Publishing CLI*, read
2026-12-08). `config.yaml` keeps the older `publisher / app / release` layout as the record of every value;
this table says where each goes.

| Portal step | From `config.yaml` |
|---|---|
| 1. Sign up at publish.solanamobile.com | – |
| 2. Publisher profile | `publisher.name`, `publisher.website` |
| 3. Identity check (KYC / KYB) | done by the publisher |
| 4. Connect publisher wallet | `publisher.address` (OWNER) |
| 5. dApp details → Save (mints the App NFT) | `app.name`, `app.android_package`, `release.catalog.en-US.*`, `app.urls.*`, icon, banner, screenshots, support / contact email (OWNER) |
| 6. Releases → New Version → upload APK → What's New → Submit | `release.files[0].uri`, `release.catalog.en-US.new_in_version` |

Later releases from a terminal:

```bash
npm install -g @solana-mobile/dapp-store-cli
export DAPP_STORE_API_KEY=…            # portal → Settings → API keys
dapp-store --apk-url https://github.com/Xx1132/dallopay-seeker-mobile/releases/download/v1.3.0/dallopay-seeker.apk \
           --keypair ./publisher-keypair.json --whats-new "$(sed -n '/new_in_version/,/saga_features/p' publishing/config.yaml | sed '1d;$d')"
```

Not done from this repository: the portal account, KYC, the publisher wallet signature and the
submission itself. They need the owner's identity and wallet.

## Release key (done 2026-12-12)

The store rejects debug-signed builds. Since 2026-12-12 the v1.4.0 APK on GitHub Releases is signed with
DalloPay's own upload key (`CN=DalloPay Seeker`, RSA 4096, SHA-256 `2420bb75fe4b3cff3a75c684cb7f7791466ed1e318927cb810213d7cd5f4849f`,
[`docs/apk-scan-v1.4.0.txt`](../docs/apk-scan-v1.4.0.txt)); v1.3.0 was debug-signed. CI signs with it from these
repository secrets ([`plugins/with-release-signing.js`](../plugins/with-release-signing.js)), set the same way:

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore dallopay-upload.keystore -alias dallopay-upload -keyalg RSA -keysize 4096 -validity 10000
gh secret set ANDROID_KEYSTORE_BASE64 -R Xx1132/dallopay-seeker-mobile < <(base64 -w0 dallopay-upload.keystore)
gh secret set ANDROID_KEY_ALIAS -R Xx1132/dallopay-seeker-mobile --body dallopay-upload
gh secret set ANDROID_KEYSTORE_PASSWORD -R Xx1132/dallopay-seeker-mobile   # prompts
gh secret set ANDROID_KEY_PASSWORD -R Xx1132/dallopay-seeker-mobile        # prompts
```

Keep the keystore offline: every later release of `app.dallopay.seeker` must be signed with the same key.
