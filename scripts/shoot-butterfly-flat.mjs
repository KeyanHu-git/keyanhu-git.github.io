import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const OUT = '.preview/butterfly-debug'
mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  defaultViewport: { width: 1024, height: 1024, deviceScaleFactor: 1 },
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--ignore-gpu-blocklist']
})
const page = await browser.newPage()
// FLAP=0 means wings folded vertically (vs π/2 which is fully open horizontal)
// For top-down silhouette we want pitch=π/2 (look down) + flap=0 (wings flat-open
// in our coord convention where flap=0 puts wing direction along body-y).
const url = `http://127.0.0.1:5173/?debug=butterfly&yaw=0&pitch=${Math.PI / 2}&roll=0&flap=0`
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
await new Promise(r => setTimeout(r, 1800))
await page.screenshot({ path: `${OUT}/top-flat.png`, fullPage: false })
await browser.close()
console.log('wrote top-flat.png')
