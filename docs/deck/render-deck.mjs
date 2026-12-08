// Renders docs/deck/deck.html to one JPEG per slide (docs/deck/slides/) and docs/deck/dallopay-seeker-v1.3-deck.pdf.
// The PDF is made of those JPEGs: printed directly, the site's film grain made it about 50 MB.
//   node docs/deck/render-deck.mjs [--pw <path to playwright-core>] [--channel msedge|chrome]
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const require = createRequire(import.meta.url);
const {chromium} = opt('--pw') ? require(path.resolve(opt('--pw'))) : require('playwright-core');
const browser = await chromium.launch({channel: opt('--channel') ?? 'msedge', headless: true});
const page = await browser.newPage({viewport: {width: 1920, height: 1080}, deviceScaleFactor: 1});
await page.goto(pathToFileURL(path.join(HERE, 'deck.html')).href, {waitUntil: 'load'});
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
const out = path.join(HERE, 'slides');
fs.rmSync(out, {recursive: true, force: true}); fs.mkdirSync(out);
const slides = await page.$$('section.slide');
const files = [];
for (const [i, s] of slides.entries()) {
  const file = path.join(out, `slide-${String(i + 1).padStart(2, '0')}.jpg`);
  await s.screenshot({path: file, type: 'jpeg', quality: 90});
  files.push(file);
}
const sheet = path.join(out, 'print.html');
fs.writeFileSync(sheet, `<!doctype html><style>@page{size:1920px 1080px;margin:0}body{margin:0}img{display:block;width:1920px;height:1080px;break-after:page}</style>` +
  files.map(f => `<img src="${path.basename(f)}">`).join(''));
await page.goto(pathToFileURL(sheet).href, {waitUntil: 'load'});
await page.pdf({path: path.join(HERE, 'dallopay-seeker-v1.3-deck.pdf'), width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: true});
fs.rmSync(sheet);
await browser.close();
console.log(`${slides.length} slides`);
