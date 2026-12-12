# v1.4 demo film

Same pipeline as [v1.3](../v1.3/README.md): the **v1.4.0 release APK** and the official Mobile Wallet Adapter
**fakewallet** on a real Android 14 emulator in GitHub Actions, driven by [Maestro](https://maestro.mobile.dev),
each scene recorded with `adb shell screenrecord`, then composed in the dallopay.com look.

New scene: **04a · Best way to pay** ([`.maestro/demo/04a-rank.yaml`](../../.maestro/demo/04a-rank.yaml)). The
recorder opens a plain ₩4,500 checkout; the app reads the wallet, guards every token for the bill in one batch
and ranks them SAFE / CAUTION / BLOCK. The devnet faucet refused the test wallet that day, so the wallet is
empty: the screen says it cannot cover the bill and marks nothing Recommended (the narration says so too).

| Step | Where |
|---|---|
| Scenes and narration | [`scenes.json`](scenes.json) → `audio/*.mp3` (edge-tts, en-US-AndrewNeural) |
| Slates | [`render-slates.mjs`](render-slates.mjs) → `slates/*.png` (title background: `../v1.3/site/dallopay-hero.mp4`) |
| Film | [`compose.py`](compose.py), job `film` of [`demo-recording.yml`](../../.github/workflows/demo-recording.yml) |

This cut (2:55): clips from [demo recording run 48935599341](https://github.com/Xx1132/dallopay-seeker-mobile/actions/runs/48935599341)
(2026-12-12, v1.4.0 APK `27344d0b…`, the debug-signed build of the same commit c501eb1 as the signed release `1f547c0f…`): all nine scenes passed and the crash buffer is empty. The rug-pull pick was
`HORSE` (`5UzF2RKs…fMwvRV`, pool opened 05:23:28 UTC), which `/guard` scored 25 / 100. Phone footage is played faster
than real time where the app waits for the network; the factor is printed under the phone.

The first recording of v1.4.0 (run 48931301413, on the first build) found two layout problems, fixed before
this cut: the ranking counter ran into its label, and the rate-alert scene's verdict was pushed below the new
card (that scene's flow failed).
