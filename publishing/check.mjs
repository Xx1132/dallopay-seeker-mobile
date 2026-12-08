// node publishing/check.mjs : checks the dApp Store listing against the portal's published limits.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const yaml = fs.readFileSync(path.join(here, 'config.yaml'), 'utf8')
const field = (k) => (yaml.match(new RegExp(`^\\s*${k}:\\s*(.+?)\\s*(#.*)?$`, 'm')) ?? [])[1]
const errors = []
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'}  ${msg}`); if (!cond) errors.push(msg) }

function png(file) {
  const b = fs.readFileSync(path.join(here, file))
  if (b.toString('ascii', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25], bytes: b.length }
}
const name = (yaml.match(/^app:[\s\S]*?^\s+name:\s*(.+?)\s*(#.*)?$/m) ?? [])[1]
const short = (yaml.match(/short_description:\s*(.+?)\s*#/) ?? [])[1]
ok(name && name.length <= 25, `app name "${name}" <= 25 chars (${name?.length})`)
ok(short && short.length <= 50, `short description <= 50 chars (${short?.length})`)
const icon = png('media/icon-512.png')
ok(icon.w === 512 && icon.h === 512, `icon 512x512 (${icon.w}x${icon.h})`)
ok(icon.colorType === 2, 'icon has no alpha channel (opaque background)')
const banner = png('media/banner-1200x600.png')
ok(banner.w === 1200 && banner.h === 600, `banner 1200x600 (${banner.w}x${banner.h})`)
const shots = [...yaml.matchAll(/uri:\s*(media\/screenshot-[^\s#]+)/g)].map((m) => m[1])
ok(shots.length >= 4 && shots.length <= 8, `4-8 screenshots (${shots.length})`)
const dims = shots.map((s) => png(s))
ok(dims.every((d) => d.w === dims[0].w && d.h === dims[0].h), `screenshots share one size (${dims[0].w}x${dims[0].h})`)
ok(dims.every((d) => d.w >= 1080 && d.h >= 1080), 'screenshots >= 1080 px on both sides')
ok(dims.every((d) => d.bytes < 3 * 1024 * 1024), 'screenshots < 3 MB each')
for (const k of ['privacy_policy_url', 'terms_of_use_url', 'website']) ok(/^https:\/\//.test(field(k) ?? ''), `${k} is https`)
for (const doc of ['../docs/privacy-policy.md', '../docs/terms.md', '../LICENSE']) ok(fs.existsSync(path.join(here, doc)), `${doc.replace('../', '')} exists in the repo`)
process.exit(errors.length ? 1 : 0)
