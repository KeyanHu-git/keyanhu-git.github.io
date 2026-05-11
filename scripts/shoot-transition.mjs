import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL = process.env.URL || 'http://127.0.0.1:5174/'
const OUT = '.preview'
mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--ignore-gpu-blocklist']
})
const page = await browser.newPage()
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await new Promise(r => setTimeout(r, 5000))

// smooth-ish scroll to provoke any trail accumulation
for (let i = 1; i <= 8; i++) {
  await page.evaluate((y) => window.scrollTo(0, y), i * 90)
  await new Promise(r => setTimeout(r, 90))
}
await page.screenshot({ path: '.preview/t-mid-scroll.png', fullPage: false })

await page.evaluate(() => window.scrollTo(0, 950))
await new Promise(r => setTimeout(r, 700))
await page.screenshot({ path: '.preview/t-past-hero.png', fullPage: false })

await browser.close()
console.log('ok')
