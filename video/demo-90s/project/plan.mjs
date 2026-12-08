// 90-second cut of the DalloPay Seeker mobile demo (390x844 web preview of the Expo app), from capture.mjs.
// Usage: node plan.mjs <public dir>
import fs from 'node:fs';
import path from 'node:path';
import { load, at, boxOf, frame, full, outOf, subtitles, write, clipsDir } from '../kit/plan-lib.mjs';

const PUB = process.argv[2];
const { clip, voice } = load(PUB);
const m = clip('main');
const info = JSON.parse(fs.readFileSync(path.join(clipsDir(PUB), 'info.json'), 'utf8'));
const scenes = [], captions = [], sfx = [];
const cap = (start, end, eyebrow, title, tone) => captions.push({ start, end, eyebrow, title, tone });
const scene = (s) => { scenes.push(s); sfx.push({ file: 'audio/whoosh.wav', start: Math.max(0, s.start - 0.2), volume: 0.26 }); return s; };
const box = (k) => boxOf(m, k);

// 0 · Title (0–3.5 s)
scene({ kind: 'card', start: 0, end: 3.5, eyebrow: 'Solana Seeker · Solana Pay', title: 'Scan. Check. Pay.', subtitle: 'A fiat-priced checkout that refuses unsafe tokens before the wallet opens' });

// 1 · Home: connect a wallet, live CoinGecko rates (3.5–13.6 s)
{
  const S = 3.5, E = 13.6, map = [[0, 0.1], [E - S, 9.6]];
  const o = (k) => outOf(map, at(m, k));
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [full(m, 0), full(m, o('rates') - 0.5), frame(m, o('rates') + 0.4, [17, 100, 356, 420], { max: 1.15 }), frame(m, E - S, [17, 100, 356, 420], { max: 1.15 })],
    highlights: [{ t0: o('hero') - 0.3, t1: o('connect') + 0.6, box: box('hero'), label: 'Mobile Wallet Adapter' },
      { t0: o('rates') + 0.6, t1: E - S - 0.3, box: [17, 112, 356, 300], label: 'Live rates · CoinGecko', tone: 'ok' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('connect'), volume: 0.55 });
  cap(S + 0.2, E, 'DalloPay × Solana Seeker', 'Scan a QR or tap NFC, priced in won or dollars');
}
// 2 · Merchant: ₩12,000 → Solana Pay QR + NFC tag (13.6–27.2 s)
{
  const S = 13.6, E = 27.2, map = [[0, 9.6], [E - S, 22.6]];
  const o = (k) => outOf(map, at(m, k));
  const qrBox = [71, 205, 248, 248];
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [full(m, 0), frame(m, o('amountInput'), [17, 150, 356, 260], { max: 1.3 }), frame(m, o('qr') - 0.6, [17, 150, 356, 260], { max: 1.3 }),
    frame(m, o('qr') + 0.4, [33, 190, 324, 380], { max: 1.2 }), frame(m, o('actions') + 0.4, [17, 470, 356, 240], { max: 1.35 }), frame(m, E - S, [17, 470, 356, 240], { max: 1.35 })],
    highlights: [{ t0: o('amountInput') - 0.2, t1: o('typed') + 1.2, box: box('amountInput'), label: '₩12,000' },
      { t0: o('qr') + 0.6, t1: o('actions') - 0.1, box: qrBox, label: 'Fiat-priced Solana Pay QR', tone: 'ok' },
      { t0: o('nfcButton') + 0.4, t1: o('payHere') - 0.4, box: box('nfcButton'), label: 'NFC tap-to-pay tag' },
      { t0: o('payHere') - 0.3, t1: E - S - 0.1, box: box('payHere') }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('merchantTab'), volume: 0.5 }, { file: 'audio/tick.wav', start: S + o('payHere'), volume: 0.55 });
  cap(S + 0.2, E, 'Merchant', '₩12,000 → a QR the customer scans, or an NFC tag');
}
// 3 · Pay with anything: BONK → Circuit Breaker 100/100 → Jupiter exact USDC, mainnet dry-run (27.2–45 s)
{
  const S = 27.2, E = 45.0;
  const map = [[0, 22.6], [9.5, 32.6], [11.4, 34.0], [13.8, 43.6], [E - S, 47.6]];
  const o = (k) => outOf(map, at(m, k));
  const verdict = [33, 45, 324, 170], jup = [33, 358, 324, 190];
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [full(m, 0), full(m, o('anything') - 0.3), frame(m, o('anything') + 0.3, [17, 30, 356, 380], { max: 1.2 }),
    frame(m, 11.4, [17, 30, 356, 380], { max: 1.2 }), full(m, 12.6), frame(m, 13.9, jup, { max: 1.35 }), frame(m, E - S, jup, { max: 1.35 })],
    highlights: [{ t0: o('bonk') - 0.5, t1: o('bonk') + 0.8, box: box('bonk'), label: 'Pay with BONK' },
      { t0: o('verdictBonk') + 0.2, t1: 11.2, box: verdict, label: 'Rug-Pull Circuit Breaker · 100/100', tone: 'ok' },
      { t0: 14.2, t1: E - S - 0.1, box: jup, label: 'Jupiter ExactOut · mainnet dry-run', tone: 'ok' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('bonk'), volume: 0.55 }, { file: 'audio/approve.wav', start: S + o('verdictBonk'), volume: 0.45 }, { file: 'audio/approve.wav', start: S + 13.9, volume: 0.35 });
  cap(S + 0.2, S + o('bonk') + 0.2, 'Customer', 'Pay with any token, guarded');
  cap(S + o('bonk') + 0.2, S + 11.6, 'Rug-Pull Circuit Breaker', 'Live liquidity · 24 h move · slippage · top holders', 'ok');
  cap(S + 11.6, E, 'Jupiter ExactOut', 'The merchant gets exactly 9.09 USDC', 'ok');
}
// 4 · Newest launch → fail-closed BLOCK → safe USDC route (45–64 s)
{
  const S = 45.0, E = 64.0;
  const map = [[0, 47.6], [3.3, 51.3], [5.5, 54.4], [12.5, 58.6], [15.5, 61.0], [E - S, 64.0]];
  const o = (k) => outOf(map, at(m, k));
  const sheet = [21, 170, 348, 300], usdc = [33, 165, 324, 135];
  scene({ kind: 'clip', start: S, end: E, clip: 'main', map, camera: [full(m, 0), frame(m, o('chips'), [17, 60, 356, 120], { max: 1.6 }), frame(m, o('newest') + 0.3, [17, 60, 356, 120], { max: 1.6 }),
    full(m, o('blocked')), frame(m, o('blocked') + 0.8, [21, 170, 348, 420], { max: 1.25 }), frame(m, o('route') - 0.4, [21, 170, 348, 420], { max: 1.25 }), frame(m, o('route') + 0.4, [21, 470, 348, 260], { max: 1.4 }),
    frame(m, o('usdcTap') + 0.1, [21, 470, 348, 260], { max: 1.4 }), frame(m, o('usdc') - 0.4, [17, 0, 356, 735], { max: 1.15, min: 1.15, margin: 1 }), frame(m, E - S, [17, 0, 356, 735], { max: 1.15, min: 1.15, margin: 1 })],
    highlights: [{ t0: o('newest') - 0.5, t1: o('newest') + 0.8, box: box('newest'), label: 'Newest launch', tone: 'bad' },
      { t0: o('blocked') + 1.0, t1: o('route') - 0.3, box: sheet, label: 'Score 20/100 · fail-closed', tone: 'bad' },
      { t0: o('route') + 0.5, t1: o('usdcTap') + 0.3, box: box('usdcRoute'), label: 'Safe route: the same ₩12,000 in USDC', tone: 'ok' },
      { t0: o('usdc') - 0.1, t1: E - S - 0.2, box: usdc, label: '9.09 USDC', tone: 'ok' }] });
  sfx.push({ file: 'audio/tick.wav', start: S + o('newest'), volume: 0.55 }, { file: 'audio/block.wav', start: S + o('blocked'), volume: 0.5 }, { file: 'audio/tick.wav', start: S + o('usdcTap'), volume: 0.55 });
  cap(S + 0.2, S + o('blocked'), 'Pay with anything', 'Tap the newest token on the list', 'bad');
  cap(S + o('blocked'), S + o('route') + 0.2, 'Circuit breaker tripped', 'Thin liquidity · +180% in 24 h → blocked before the wallet opens', 'bad');
  cap(S + o('route') + 0.2, E, 'Safe route', 'Same ₩12,000, as 9.09 USDC', 'ok');
}
// 5 · Settlement proof: the route simulated on Solana mainnet before signing (64–79 s)
{
  const S = 64.0, E = 79.0;
  const t = info.bonk;
  const pick = (re) => (t.match(re) || [])[0]?.trim() ?? '';
  const swap = pick(/[\d.]+M Bonk → [\d.]+ USDC/);
  const route = pick(/Route [^\n]+/);
  const sim = pick(/simulateTransaction on mainnet:[^\n]+/);
  const ref = pick(/Solana Pay reference \S+/);
  const usdcOut = (sim.match(/merchant USDC ([\d.]+)/) || [])[1] ?? '';
  const cu = (sim.match(/(\d+) CU/) || [])[1] ?? '';
  const lines = [
    `✓ Rug-Pull Circuit Breaker: BONK 100/100 · pass ≥ 60 · fail-closed`,
    `✓ Jupiter quote (swapMode=ExactOut): ${swap}`,
    `✓ ${route}`,
    `✓ One v0 transaction: compute budget → Jupiter swap → TransferChecked to the merchant → fee leg → memo`,
    `✓ simulateTransaction on Solana mainnet: merchant +${usdcOut} USDC (exact) · ${cu} CU`,
    `✓ Read-only dry run as a public holder · nothing signed`,
    `✓ ${ref} · the receipt finds the payment by this reference`,
    `✓ BiometricPrompt, then Mobile Wallet Adapter signAndSendTransactions`,
  ].map((text, i) => ({ at: 0.9 + i * 1.05, text }));
  scenes.push({ kind: 'terminal', start: S, end: E, title: 'DalloPay settlement worker · POST /settle/build (live, read-only)', command: 'curl -X POST …/settle/build  # BONK → exact USDC for order DLP-…', lines, summary: `Merchant receives exactly ${usdcOut} USDC` });
  sfx.push({ file: 'audio/whoosh.wav', start: S - 0.2, volume: 0.26 }, { file: 'audio/approve.wav', start: S + 9.6, volume: 0.5 });
}
// 6 · Outro (79–90 s)
scene({ kind: 'card', start: 79.0, end: 90.0, eyebrow: 'Solana Seeker · Solana Pay', title: 'Scan, check, pay, safely.', subtitle: 'Fiat-priced QR + NFC · Rug-Pull Circuit Breaker · Jupiter ExactOut → exact USDC · SGT holders pay 0% fee',
  points: ['QR + NFC', 'Circuit Breaker', 'Fail-closed', 'Jupiter ExactOut', 'BiometricPrompt + MWA', 'SGT 0% fee'], footer: 'github.com/Xx1132/dallopay-seeker-mobile' });

const cues = [['n1', 0.4], ['n2', 14.0], ['n3', 27.6], ['n4', 45.6], ['n5', 64.4]];
const subs = cues.flatMap(([id, t]) => subtitles(voice(id), t));
write(PUB, { framePort: 8733, fps: 60, duration: 90, layout: 'phone', brand: 'DalloPay', accent: '#9cc5ff', scenes, captions, subs, voice: cues.map(([id, t]) => ({ file: `audio/${id}.mp3`, start: t })), sfx, bed: { file: 'audio/bed.wav', volume: 0.16 } });
