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

// Research / work
await page.evaluate(() => {
  document.getElementById('work')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise((r) => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/02-research.png`, fullPage: false })

// further down research
await page.evaluate(() => window.scrollBy({ top: 900, behavior: 'instant' }))
await new Promise((r) => setTimeout(r, 1000))
await page.screenshot({ path: `${OUT}/03-research-mid.png`, fullPage: false })

// About
await page.evaluate(() => {
  document.getElementById('about')?.scrollIntoView({ behavior: 'instant', block: 'start' })
})
await new Promise((r) => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/04-about.png`, fullPage: false })

// Hover-test the orb: click expanded state
await page.evaluate(() => window.scrollTo(0, 0))
await new Promise((r) => setTimeout(r, 800))
const orbBtn = await page.$('[aria-label="expand AI companion"]')
if (orbBtn) {
  await orbBtn.click()
  await new Promise((r) => setTimeout(r, 800))
  await page.screenshot({ path: `${OUT}/05-orb-expanded.png`, fullPage: false })
}

await browser.close()
console.log('shots written to', OUT)
