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
| Slates | [`slates.py`](slates.py) → `slates/*.png` |
| Film | [`compose.py`](compose.py), job `film` (ffmpeg) → `docs/demo-video.mp4` + `.srt` |

Nothing in the phone window is mocked: every frame there is the emulator's screen. Scenes are played
faster than real time where the app waits for the network or Maestro waits for the UI to settle; the
factor is printed under the phone. Not shown live: a signed devnet payment (Devnet's RPC faucet is closed,
so the emulator wallet had no SOL), a camera QR scan and an NFC tap (the emulator has no camera target
or NFC radio; the same `dallopay://` payloads are covered by the Send and Merchant scenes).
