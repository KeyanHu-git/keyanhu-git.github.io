import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL = process.env.URL || 'http://127.0.0.1:5173/'
const OUT = '.preview'

mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-webgl',
    '--use-gl=swiftshader',
    '--ignore-gpu-blocklist'
  ]
})

const page = await browser.newPage()
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
// wait long enough for sampler + subtitle type-in to finish (~3.7s)
await new Promise((r) => setTimeout(r, 6000))

// Hero
await page.screenshot({ path: `${OUT}/01-hero.png`, fullPage: false })

// Full page
await page.screenshot({ path: `${OUT}/00-full.png`, fullPage: true })

// Cover (paper)
await page.evaluate(() => {
  document.getElementById('cover')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise((r) => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/02-cover.png`, fullPage: false })

// Feature 01
await page.evaluate(() => {
  document.getElementById('f-01')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise((r) => setTimeout(r, 1200))
await page.screenshot({ path: `${OUT}/03-feature-01.png`, fullPage: false })

// further down feature 01
await page.evaluate(() => window.scrollBy({ top: 900, behavior: 'instant' }))
await new Promise((r) => setTimeout(r, 800))
await page.screenshot({ path: `${OUT}/04-feature-01-mid.png`, fullPage: false })

// margin (about)
await page.evaluate(() => {
  document.getElementById('margin')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise((r) => setTimeout(r, 1200))
await page.screenshot({ path: `${OUT}/05-margin.png`, fullPage: false })

await browser.close()
console.log('shots written to', OUT)
