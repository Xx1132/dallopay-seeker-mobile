# Brand assets (from dallopay.com)

The film's slates, the title overlay and the deck use the dallopay.com look. Nothing here is drawn anew:

| File | Source |
|---|---|
| `dallopay-logo.svg` | DalloPay's vector logo master, `apps/parcelpay/brand-assets/dallopay-icon.svg` in the DalloPay web repo (the icon dallopay.com serves) |
| `dallopay-field.css` | The site's field texture and block surface (`fieldTokensCss` + `fieldLayerCss` of `apps/parcelpay/visual-fx/design-tokens.mjs`): navy haze, film grain, hairline rules, floor shade |
| `app-icons/*.svg` | The DalloPay Android app's icon sources (`apps/mobile/assets/*.svg`), drawn from the logo master |
| `pretendard-variable-1.3.9.woff2`, `Pretendard-SemiBold.otf` | Pretendard (SIL Open Font License 1.1), the typeface dallopay.com uses |

`video/v1.3/site/dallopay-hero.mp4` is the dallopay.com home hero (the figure's 7.35 s loop, twice), captured frame by
frame from the live site with `video/v1.3/capture-site-hero.mjs` (GET requests only; the cookie card, the motion and
share buttons and the scrollbar are hidden).

The app's icons are this logo too (owner's decision, 2026-12-09): `scripts/brand-icons.mjs` renders
`assets/images/` (launcher, adaptive foreground/background/monochrome, splash, notification, favicon, store icon) and
`publishing/media/icon-512.png` + `banner-1200x600.png` from `dallopay-logo.svg` and `app-icons/*.svg`, the Android icon
sources of the DalloPay app generated from the same master. They replace the earlier "D" with tap-to-pay waves.
