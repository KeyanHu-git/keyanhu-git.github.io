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
await new Promise(r => setTimeout(r, 4500))

await page.screenshot({ path: `${OUT}/d-1-hero.png`, fullPage: false })

// scroll to enter pixel-diffusion section (top of it)
const vh = 900
await page.evaluate((y) => window.scrollTo(0, y), vh + 100)
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-2-noisy.png`, fullPage: false })

// mid-progress
await page.evaluate((y) => window.scrollTo(0, y), vh * 1.7)
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-3-mid.png`, fullPage: false })

// late progress
await page.evaluate((y) => window.scrollTo(0, y), vh * 2.4)
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-4-late.png`, fullPage: false })

// fully past — issue cover
await page.evaluate((y) => window.scrollTo(0, y), vh * 3.3)
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-5-cover.png`, fullPage: false })

// works
await page.evaluate(() => {
  document.getElementById('works')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-6-works.png`, fullPage: false })

// margin
await page.evaluate(() => {
  document.getElementById('margin')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/d-7-margin.png`, fullPage: false })

await browser.close()
console.log('ok')
