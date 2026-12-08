// Draws the v1.3 film's slates in the dallopay.com theme (brand/: the site's field texture and block
// surface, the DalloPay logo, Pretendard) and renders them to PNG with a headless Chromium/Edge.
//
//   node video/v1.3/render-slates.mjs [--pw <path to playwright-core>] [--channel msedge|chrome]
//
// Writes video/v1.3/slates/<id>.png (1920x1080), slates/title-overlay.png (transparent lower third over
// the dallopay.com hero clip) and slates/phone-mask.png (rounded corners for the emulator clip).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const require = createRequire(import.meta.url);
const {chromium} = opt('--pw') ? require(path.resolve(opt('--pw'))) : require('playwright-core');

export const PHONE = {x: 196, y: 36, w: 454, h: 1008, radius: 34};
const scenes = JSON.parse(fs.readFileSync(path.join(HERE, 'scenes.json'), 'utf8'));
const brand = p => pathToFileURL(path.join(ROOT, 'brand', p)).href;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const base = (body, {field = true} = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand('dallopay-field.css')}">
<style>
@font-face{font-family:Pretendard;src:url('${brand('pretendard-variable-1.3.9.woff2')}') format('woff2');font-weight:100 900}
*{box-sizing:border-box}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
${field ? '' : 'html:root,html:root::before{background:transparent!important}'}
body{font-family:Pretendard,sans-serif;color:#f4f7fb;letter-spacing:-.016em;-webkit-font-smoothing:antialiased;position:relative}
.brand{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:750;letter-spacing:-.04em;color:#f4f7fb}
.brand img{width:46px;height:46px;border-radius:12px}
.brand .sub{font-size:21px;font-weight:550;letter-spacing:-.01em;color:#9fb3d9;padding:6px 14px;border-radius:999px;background:rgba(214,228,255,.07);margin-left:6px}
.label{font:650 19px/1.3 ui-sans-serif,system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:#85b0ff}
h1{font-weight:500;font-size:74px;line-height:1.05;letter-spacing:-.03em;margin:22px 0 34px;color:#f4f7fb}
p{font-size:28px;line-height:1.5;color:#c3cfe4;margin:0 0 18px;letter-spacing:-.012em}
.block{background:var(--dp-block);border:1px solid rgba(214,228,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 30px 80px rgba(2,10,24,.45)}
.pill{display:inline-flex;align-items:center;gap:10px;height:56px;padding:0 26px;border-radius:999px;font-size:22px;font-weight:600;letter-spacing:-.02em}
.pill.ivory{background:#f4f1e8;color:#0b1830}
.pill.quiet{background:rgba(214,228,255,.08);border:1px solid rgba(214,228,255,.14);color:#eef4ff}
.foot{position:absolute;bottom:40px;display:flex;justify-content:space-between;font-size:19px;color:#7f8fb0;letter-spacing:-.005em}
.foot b{font-weight:600;color:#a9bbdc}
</style></head><body>${body}</body></html>`;

const logo = `<img src="${brand('dallopay-logo.svg')}" alt="">`;

function sceneHtml(s) {
  const {x, y, w, h, radius} = PHONE;
  return base(`
<div class="block" style="position:absolute;left:${x - 18}px;top:${y - 18}px;width:${w + 36}px;height:${h + 36}px;border-radius:${radius + 18}px"></div>
<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${radius}px;background:#02060f"></div>
<div class="brand" style="position:absolute;left:760px;top:62px">${logo}DalloPay<span class="sub">Seeker · v1.3</span></div>
<div style="position:absolute;left:760px;top:170px;width:1060px;height:760px;display:flex;flex-direction:column;justify-content:center">
  <div class="label">${esc(s.label)}</div>
  <h1>${esc(s.title)}</h1>
  ${s.caption.map(c => `<p>${esc(c)}</p>`).join('')}
</div>
<div class="foot" style="left:760px;right:96px"><span>github.com/Xx1132/dallopay-seeker-mobile</span><span>Data: <b>Powered by CoinGecko API</b></span></div>`);
}

function outroHtml(s) {
  const lines = s.caption.filter(c => !/^(Data:|APK:)/.test(c));
  return base(`
<div class="brand" style="position:absolute;left:336px;top:40px">${logo}DalloPay</div>
<div style="position:absolute;left:1150px;top:250px;width:520px;height:520px;border-radius:50%;background:radial-gradient(circle,rgba(59,130,246,.32),rgba(59,130,246,0) 68%)"></div>
<img src="${brand('dallopay-logo.svg')}" alt="" style="position:absolute;left:1240px;top:340px;width:340px;height:340px;border-radius:78px;box-shadow:0 40px 120px rgba(2,10,24,.6),0 0 0 1px rgba(214,228,255,.12)">
<div style="position:absolute;left:336px;top:150px;width:820px;height:800px;display:flex;flex-direction:column;justify-content:center">
  <div class="label">DalloPay Seeker · v1.3.0 · Solana Mobile</div>
  <h1 style="font-size:92px;line-height:1.03">Built for Seeker.<br>Powered by<br>CoinGecko API.</h1>
  ${lines.map(c => `<p>${esc(c)}</p>`).join('')}
  <div style="display:flex;gap:16px;margin-top:26px">
    <span class="pill ivory">Download the v1.3.0 APK</span>
    <span class="pill quiet">dallopay.com</span>
  </div>
</div>
<div class="foot" style="left:336px;right:336px"><span>github.com/Xx1132/dallopay-seeker-mobile/releases</span><span>Data: <b>Powered by CoinGecko API</b> · coingecko.com/en/api</span></div>`);
}

// Lower third over the dallopay.com hero clip (transparent outside the card)
function titleOverlayHtml(s) {
  return base(`
<div class="block" style="position:absolute;left:336px;top:790px;width:1240px;height:214px;border-radius:28px;background:var(--dp-sheet-field);display:flex;align-items:center;gap:30px;padding:0 40px">
  <img src="${brand('dallopay-logo.svg')}" style="width:120px;height:120px;border-radius:30px;flex:none" alt="">
  <div>
    <div class="label" style="font-size:17px">Solana Mobile · Seeker · Android</div>
    <div style="display:flex;align-items:center;gap:18px;margin:8px 0 10px">
      <div style="font-size:54px;font-weight:600;letter-spacing:-.035em">DalloPay Seeker</div>
      <span class="pill ivory" style="height:44px;font-size:19px;padding:0 18px">v1.3.0</span>
    </div>
    <div style="font-size:24px;color:#c3cfe4;letter-spacing:-.01em">${esc(s.caption[0])} Real Android 14 emulator, release APK.</div>
  </div>
</div>`, {field: false});
}

const maskHtml = () => `<!doctype html><html><body style="margin:0;background:#000;width:${PHONE.w}px;height:${PHONE.h}px">
<div style="width:${PHONE.w}px;height:${PHONE.h}px;border-radius:${PHONE.radius}px;background:#fff"></div></body></html>`;

const out = path.join(HERE, 'slates');
fs.mkdirSync(out, {recursive: true});
const work = path.join(HERE, '.render');
fs.mkdirSync(work, {recursive: true});
const browser = await chromium.launch({channel: opt('--channel') ?? 'msedge', headless: true});
const page = await browser.newPage({viewport: {width: 1920, height: 1080}, deviceScaleFactor: 1});
async function shot(name, html, {transparent = false, size} = {}) {
  const file = path.join(work, name + '.html');
  fs.writeFileSync(file, html);
  if (size) await page.setViewportSize(size); else await page.setViewportSize({width: 1920, height: 1080});
  await page.goto(pathToFileURL(file).href, {waitUntil: 'load'});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({path: path.join(out, name + '.png'), omitBackground: transparent});
  console.log(name);
}
for (const s of scenes) {
  if (s.kind === 'card' && s.id.startsWith('00')) await shot('title-overlay', titleOverlayHtml(s), {transparent: true});
  else if (s.kind === 'card') await shot(s.id, outroHtml(s));
  else await shot(s.id, sceneHtml(s));
}
await shot('phone-mask', maskHtml(), {size: {width: PHONE.w, height: PHONE.h}});
await browser.close();
fs.rmSync(work, {recursive: true, force: true});
