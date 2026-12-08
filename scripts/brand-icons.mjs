// Renders the app's icons from the DalloPay logo master (brand/dallopay-logo.svg) and the Android icon
// sources of the DalloPay app (brand/app-icons/*.svg, generated from the same master), at the exact pixel sizes.
//   node scripts/brand-icons.mjs [--pw <path to playwright-core>] [--channel msedge|chrome]
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const require = createRequire(import.meta.url);
const {chromium} = opt('--pw') ? require(path.resolve(opt('--pw'))) : require('playwright-core');
const NAVY = '#07111F';
const svg = f => pathToFileURL(path.join(ROOT, 'brand', f)).href;
// [output, size, source, background (null = transparent)]
const jobs = [
  ['assets/images/icon.png', 1024, 'app-icons/launcher-legacy.svg', NAVY],
  ['assets/images/android-icon-foreground.png', 1024, 'app-icons/adaptive-foreground.svg', null],
  ['assets/images/android-icon-background.png', 1024, null, NAVY],
  ['assets/images/android-icon-monochrome.png', 1024, 'app-icons/monochrome.svg', null],
  ['assets/images/splash-icon.png', 512, 'app-icons/splash-icon.svg', null],
  ['assets/images/notification-icon.png', 96, 'app-icons/notification-icon.svg', null],
  ['assets/images/favicon.png', 48, 'dallopay-logo.svg', null],
  ['assets/images/store-icon-512.png', 512, 'app-icons/play-store-icon.svg', NAVY],
  ['publishing/media/icon-512.png', 512, 'app-icons/play-store-icon.svg', NAVY],
];
const browser = await chromium.launch({channel: opt('--channel') ?? 'msedge', headless: true});
const page = await browser.newPage({deviceScaleFactor: 1});
for (const [out, size, src, bg] of jobs) {
  await page.setViewportSize({width: size, height: size});
  const file = path.join(ROOT, '.icon.html');
  fs.writeFileSync(file, `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;background:${bg ?? 'transparent'}">` +
    (src ? `<img src="${svg(src)}" style="display:block;width:${size}px;height:${size}px">` : '') + '</body></html>');
  await page.goto(pathToFileURL(file).href, {waitUntil: 'load'});
  await page.screenshot({path: path.join(ROOT, out), omitBackground: !bg});
  fs.rmSync(file);
  console.log(out, size);
}
await browser.close();

// dApp Store banner (1200x600) in the dallopay.com look
{
  const b = await chromium.launch({channel: opt('--channel') ?? 'msedge', headless: true});
  const p = await b.newPage({viewport: {width: 1200, height: 600}, deviceScaleFactor: 1});
  const file = path.join(ROOT, '.banner.html');
  fs.writeFileSync(file, `<!doctype html><html><head><link rel="stylesheet" href="${svg('dallopay-field.css')}"><style>
@font-face{font-family:Pretendard;src:url('${svg('pretendard-variable-1.3.9.woff2')}') format('woff2');font-weight:100 900}
html,body{margin:0;width:1200px;height:600px;overflow:hidden}body{font-family:Pretendard,sans-serif;color:#f4f7fb;-webkit-font-smoothing:antialiased}
</style></head><body>
<div style="position:absolute;left:760px;top:60px;width:480px;height:480px;border-radius:50%;background:radial-gradient(circle,rgba(59,130,246,.32),rgba(59,130,246,0) 68%)"></div>
<img src="${svg('dallopay-logo.svg')}" style="position:absolute;left:830px;top:130px;width:340px;height:340px;border-radius:78px;box-shadow:0 30px 90px rgba(2,10,24,.6),0 0 0 1px rgba(214,228,255,.12)">
<div style="position:absolute;left:72px;top:0;height:600px;width:720px;display:flex;flex-direction:column;justify-content:center">
<div style="font:650 17px/1.3 ui-sans-serif,system-ui,sans-serif;letter-spacing:.09em;color:#85b0ff">SOLANA MOBILE · SEEKER</div>
<div style="font-size:84px;font-weight:600;letter-spacing:-.035em;line-height:1.02;margin:16px 0 18px">DalloPay Seeker</div>
<div style="font-size:40px;font-weight:500;letter-spacing:-.025em;color:#dbe5f7">Scan. Check. Tap to pay.</div>
<div style="font-size:22px;color:#a9bbdc;margin-top:18px;letter-spacing:-.01em">Price in won or dollars · live CoinGecko quote · rug-pull check</div>
</div></body></html>`);
  await p.goto(pathToFileURL(file).href, {waitUntil: 'load'});
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({path: path.join(ROOT, 'publishing/media/banner-1200x600.png')});
  fs.rmSync(file);
  await b.close();
  console.log('publishing/media/banner-1200x600.png 1200x600');
}
