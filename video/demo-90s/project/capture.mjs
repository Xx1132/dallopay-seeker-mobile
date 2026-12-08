// Seeker mobile demo footage: the app's Expo web build at 390x844 (device scale 3), driven like a phone (touch dot).
// The web build cannot reach the Android Mobile Wallet Adapter, so it is built with a stand-in that holds a throwaway
// devnet test key (window.__DEMO_WALLET_SECRET); live rates, the Rug-Pull Circuit Breaker and the Jupiter route are the
// app's real calls through its CoinGecko proxy and Solana mainnet simulation.
// Usage: node capture.mjs <playwright-core dir> <chrome.exe> <out dir> <app url> <test key json>
import { openRecorder } from '../kit/capture-lib.mjs';
import fs from 'node:fs';

const [PW, CHROME, OUT, APP, KEY] = process.argv.slice(2);
const secret = JSON.parse(fs.readFileSync(KEY, 'utf8'));
fs.mkdirSync(OUT, { recursive: true });
const rec = await openRecorder({ pw: PW, chrome: CHROME, outDir: OUT, viewport: { width: 390, height: 844 }, dpr: 3, touch: true });
await rec.context.addInitScript((s) => { window.__DEMO_WALLET_SECRET = s; }, secret);
const text = (t) => `text="${t}"`;
const info = {};
await rec.clip('main', APP, async (h) => {
  const { page, sleep, mark, hover, clickOn, box, scrollToY, scrollTo } = h;
  const tap = async (sel, k) => { await clickOn(sel, 450, k); await sleep(350); };
  const swipe = async (dy) => { const y = await page.evaluate(() => { const s = [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 40 && getComputedStyle(d).overflowY !== 'visible'); return s ? s.scrollTop : scrollY; }); await scrollIn(y + dy); };
  const scroller = () => page.evaluate(() => { const all = [...document.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(d).overflowY)); all.sort((a, b) => b.clientHeight - a.clientHeight); if (all[0]) all[0].setAttribute('data-vscroll', '1'); return !!all[0]; });
  const scrollIn = async (y, ms = 900) => { if (await scroller()) await h.scrollEl('[data-vscroll="1"]', y, ms); else await scrollToY(y, ms); };
  const reveal = async (sel, off = 160) => {
    const y = await page.locator(sel).first().evaluate((el, o) => {
      document.querySelectorAll('[data-vscroll]').forEach((d) => d.removeAttribute('data-vscroll'));
      let sc = el.parentElement;
      while (sc && !(sc.scrollHeight > sc.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      const r = el.getBoundingClientRect();
      if (!sc) return { win: true, y: scrollY + r.top - o };
      sc.setAttribute('data-vscroll', '1');
      return { win: false, y: sc.scrollTop + r.top - sc.getBoundingClientRect().top - o + 60 };
    }, off, { timeout: 15000 });
    if (y.win) await scrollToY(Math.max(0, y.y), 900); else await h.scrollEl('[data-vscroll="1"]', Math.max(0, y.y), 900);
  };
  await page.waitForSelector(text('Connect Wallet'), { timeout: 60000 });
  await page.waitForFunction(() => /\$/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  mark('home');
  await box('hero', text('Connect Wallet'));
  await tap(text('Connect Wallet'), 'connect');
  await sleep(1200);
  await reveal(':text("Live rates")', 120).catch(() => {}); await sleep(1600);
  mark('rates');
  await box('ratesHead', text('Live rates')).catch(() => {});
  await sleep(1200);
  // Merchant: a won-priced request as QR + NFC tag
  await tap(text('Merchant'), 'merchantTab'); await sleep(1200);
  const amount = page.locator('input[inputmode="decimal"]').first();
  await amount.waitFor({ timeout: 15000 });
  await box('amountInput', 'input[inputmode="decimal"]');
  await amount.click(); await amount.fill(''); await sleep(200);
  for (const ch of '12000') { await page.keyboard.type(ch); await sleep(110); }
  mark('typed'); await sleep(900);
  await page.keyboard.press('Tab').catch(() => {});
  await sleep(1200);
  const qr = page.locator('svg').filter({ has: page.locator('path, rect') }).last();
  await reveal('svg:has(rect[width="220"])', 230).catch(() => {}); await sleep(1500);
  mark('qr');
  info.merchant = await page.evaluate(() => document.body.innerText.slice(0, 900));
  const payHere = page.locator('text=/Pay it here/i').first();
  if (await payHere.count()) {
    await reveal('button:has-text("Pay it here")', 420); await sleep(900);
    mark('actions');
    await box('nfcButton', 'button:has-text("Write NFC tap-to-pay tag")').catch(() => {});
    await sleep(1600);
    await tap('button:has-text("Pay it here")', 'payHere');
  }
  else { await tap(text('Scan & Pay'), 'scanTab'); await sleep(1000); await tap('[data-testid="demo-request"]', 'demo'); }
  await sleep(2500);
  mark('pay');
  await page.waitForFunction(() => /Pay with/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  await sleep(2000);
  info.pay = await page.evaluate(() => document.body.innerText.slice(0, 1500));
  // Pay with anything: BONK -> Circuit Breaker
  await reveal(':text("Pay with anything")', 120); await sleep(800);
  mark('anything');
  await tap(':text-is("BONK")', 'bonk');
  await page.waitForFunction(() => /SAFE TO PAY|PAYMENT BLOCKED/.test(document.body.innerText), null, { timeout: 45000 }).catch(() => {});
  await sleep(800);
  await reveal(':text-matches("SAFE TO PAY|PAYMENT BLOCKED")', 140); await sleep(600);
  mark('verdictBonk');
  await box('verdictBonk', ':text-matches("SAFE TO PAY|PAYMENT BLOCKED")').catch(() => {});
  await sleep(2500);
  await page.waitForFunction(() => /mainnet dry-run ✓/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
  await sleep(600);
  await reveal(':text("JUPITER → EXACT USDC")', 200).catch(() => {}); await sleep(900);
  mark('jupiter');
  await box('jupiter', ':text-matches("simulateTransaction on mainnet")').catch(() => {});
  await box('dryrun', ':text("mainnet dry-run ✓")').catch(() => {});
  await sleep(4200);
  info.bonk = await page.evaluate(() => document.body.innerText.slice(0, 3000));
  // Newest launch -> fail-closed BLOCK sheet with the USDC route
  await reveal(':text("Pay with anything")', 120); await sleep(800);
  const fire = page.locator('[data-testid^="paywith-🔥"]').first();
  if (await fire.count()) {
    await fire.evaluate((e) => new Promise((done) => { let a = e; while (a && !(a.scrollWidth > a.clientWidth + 5 && /auto|scroll/.test(getComputedStyle(a).overflowX))) a = a.parentElement; if (!a) return done(); const from = a.scrollLeft, to = a.scrollWidth - a.clientWidth, t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / 700); a.scrollLeft = from + (to - from) * (1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); }));
    await sleep(700);
    mark('chips');
    await tap('[data-testid^="paywith-🔥"]', 'newest');
    await page.waitForFunction(() => /CIRCUIT BREAKER TRIPPED/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
    await sleep(1200);
    mark('blocked');
    await box('sheetTitle', ':text("CIRCUIT BREAKER TRIPPED")').catch(() => {});
    await sleep(3800);
    await box('usdcRoute', '[data-testid="pay-usdc-instead"]').catch(() => {});
    mark('route');
    await sleep(2200);
    info.blocked = await page.evaluate(() => document.body.innerText.slice(0, 3000));
    await tap('[data-testid="pay-usdc-instead"]', 'usdcTap');
    await sleep(2500);
    mark('usdc');
    await box('payButton', ':text-matches("^Pay .*USDC")').catch(() => {});
    await sleep(4000);
    info.usdc = await page.evaluate(() => document.body.innerText.slice(0, 3000));
  } else mark('noNewest');
  mark('end');
}, { waitFor: 'body', settle: 2500 });
await rec.close();
fs.writeFileSync(`${OUT}/info.json`, JSON.stringify(info, null, 1));
console.log(JSON.stringify(info, null, 1).slice(0, 4000));
