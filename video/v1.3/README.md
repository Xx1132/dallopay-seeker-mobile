# v1.3 demo film

Recorded on a real Android 14 emulator (GitHub Actions, `reactivecircus/android-emulator-runner`, Pixel 6
profile) running the **v1.3.0 release APK** and the official Mobile Wallet Adapter **fakewallet**
(`fakewallet-v1-release.apk`, sha256 checked). [Maestro](https://maestro.mobile.dev) taps the app like a user;
`adb shell screenrecord` records each scene on the device.

| Step | Where |
|---|---|
| Scene flows | [`.maestro/demo/`](../../.maestro/demo) |
| Recording (per-scene clips, logcat, timings) | [`scripts/demo/record-demo.sh`](../../scripts/demo/record-demo.sh), workflow [`demo-recording.yml`](../../.github/workflows/demo-recording.yml) job `record` |
| Narration | [`scenes.json`](scenes.json) → `audio/*.mp3` (edge-tts, en-US-AndrewNeural) |
| Look | dallopay.com: the site's field texture, block surface, DalloPay logo and Pretendard ([`brand/`](../../brand/README.md)) |
| Slates | [`render-slates.mjs`](render-slates.mjs) (HTML rendered in headless Edge) → `slates/*.png`, `title-overlay.png`, `phone-mask.png` |
| Title | the dallopay.com home hero, captured frame by frame from the live site ([`capture-site-hero.mjs`](capture-site-hero.mjs) → `site/dallopay-hero.mp4`) |
| Film | [`compose.py`](compose.py), job `film` (ffmpeg) → `docs/demo-video.mp4` + `.srt`; [`demo-film.yml`](../../.github/workflows/demo-film.yml) re-composes from an earlier run's clips |

Nothing in the phone window is mocked: every frame there is the emulator's screen. Scenes are played
faster than real time where the app waits for the network or Maestro waits for the UI to settle; the
factor is printed under the phone.

This cut (2:48): emulator clips from [demo recording run 48121617827](https://github.com/Xx1132/dallopay-seeker-mobile/actions/runs/48121617827)
(2026-12-08, about 17:46–17:53 UTC on the emulator clock, final v1.3.0 APK `fa938753…`): all eight scenes passed and the
crash buffer is empty. The rug-pull pick was `CHRONOS` (`NPzguUUh…NNpump`, pool opened 17:47:15 UTC), which `/guard`
scored 0 / 100; the app's own check tripped the Circuit Breaker on it. Composed in the dallopay.com look by
[film run 48129889153](https://github.com/Xx1132/dallopay-seeker-mobile/actions/runs/48129889153); the title's background is
the dallopay.com home hero captured from the live site on 2026-12-09.

How two scenes are set up:

- **Rug-pull block.** The verdict is live, so the newest launch alone does not always fail (on the
  2026-12-08 run it scored 70 and passed). Before the scene, the recorder walks CoinGecko `new_pools`
  through the same `/guard` endpoint the app calls and opens checkout with the first token it blocks
  (`paywith=<mint>`). The pick, its score and its pool time are in the run's `scenes.tsv`. The app then
  asks `/guard` again on its own and shows its own verdict.
- **NFC.** The emulator has no NFC radio, so `adb` sends the `NDEF_DISCOVERED` intent Android sends when a
  tag carrying `dallopay://pay?to=lorena.skr…` is tapped, after a force-stop, so the app cold-starts from
  it. That run found a crash: once a wallet had connected, every cold start failed (the wallet library
  restored `account.address` as a string). Fixed before this cut; regression test
  `tests/wallet-revive.test.mts`.

Not shown live: a signed devnet payment (Devnet's RPC faucet is closed, so the emulator wallet had no
SOL), a camera QR scan (no camera target on the emulator) and a physical NFC tap.
