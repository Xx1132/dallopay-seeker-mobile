// Records the dallopay.com home hero (the figure's 7.35 s loop) frame by frame at 1920x1080.
// usage: PLAYWRIGHT_CORE=<dir> FFMPEG=<ffmpeg> node video/v1.3/capture-site-hero.mjs video/v1.3/site/dallopay-hero.mp4 [loops=2]
// GET only: every non-GET request is answered in the browser, so nothing is written on the site.
import path from 'node:path';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const {chromium} = createRequire(import.meta.url)(PW);
const [out, loopsArg = '2'] = process.argv.slice(2);
const browser = await chromium.launch({channel: 'msedge', headless: true});
const context = await browser.newContext({viewport: {width: 1920, height: 1080}, deviceScaleFactor: 1, bypassCSP: true, colorScheme: 'dark', reducedMotion: 'no-preference',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36 Edg/142.0 dallopay-deploy-check'});
await context.route('**/*', route => route.request().method() === 'GET' ? route.continue() : route.fulfill({status: 204, body: ''}));
await context.addInitScript(() => {
  const queue = []; let id = 0, now = 1000;
  window.requestAnimationFrame = fn => { queue.push(fn); return ++id; };
  window.cancelAnimationFrame = () => {};
  window.__turn = dt => { now += dt; for (const fn of queue.splice(0)) { try { fn(now); } catch (error) { console.error(error); } } };
});
const page = await context.newPage();
await page.goto('https://dallopay.com/?lang=en', {waitUntil: 'load'});
await page.waitForTimeout(2500);
const reject = page.getByRole('button', {name: 'Reject all'});
if (await reject.count()) await reject.first().click().catch(() => {});
// no cookie card, no floating controls in the film
await page.addStyleTag({content: '[aria-label*="cookies" i],[class*="consent" i],#ih-site-share,[data-figure-toggle]{display:none!important}html{scrollbar-width:none}'});
await page.evaluate(() => document.querySelectorAll('button').forEach(b => { if (/Pause background motion|Play background motion|^\s*Share\s*$/.test(b.textContent)) b.style.visibility = 'hidden'; }));
for (let i = 0; i < 20; i++) await page.evaluate(() => window.__turn(34));
await page.waitForTimeout(800);
let n = 0;
// frames go straight into ffmpeg (no frame files on disk)
const enc = spawn(FFMPEG, ['-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', out], {stdio: ['pipe', 'ignore', 'pipe']});
let err = ''; enc.stderr.on('data', d => { err = (err + d).slice(-800); });
const done = new Promise(r => enc.on('close', r));
const loop = Math.round(7.35 * 30), total = Math.round(loop * Number(loopsArg));
for (let i = 0; i < total; i++) {
  await page.evaluate(step => window.__turn(step), 7350 / loop);
  const jpg = await page.screenshot({type: 'jpeg', quality: 95});
  if (!enc.stdin.write(jpg)) await new Promise(r => enc.stdin.once('drain', r));
  n++;
}
await browser.close();
enc.stdin.end();
if (await done !== 0) { console.error(err); process.exit(1); }
console.log(JSON.stringify({out, frames: n, seconds: n / 30, bytes: (await fs.stat(out)).size}));
