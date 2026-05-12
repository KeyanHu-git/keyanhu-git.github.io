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
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--ignore-gpu-blocklist']
})
const page = await browser.newPage()
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await new Promise(r => setTimeout(r, 4500))   // wait for initial settle
await page.screenshot({ path: `${OUT}/v10-1-home.png`, fullPage: false })

// trigger discriminative
await page.evaluate(() => {
  const btns = document.querySelectorAll('nav button')
  ;(btns[1]).click()
})
// catch mid-flight (~0.45 s in)
await new Promise(r => setTimeout(r, 450))
await page.screenshot({ path: `${OUT}/v10-2-midflight.png`, fullPage: false })

// settled discriminative
await new Promise(r => setTimeout(r, 900))
await page.screenshot({ path: `${OUT}/v10-3-discriminative.png`, fullPage: false })

// next: change
await page.evaluate(() => {
  const btns = document.querySelectorAll('nav button')
  ;(btns[2]).click()
})
await new Promise(r => setTimeout(r, 450))
await page.screenshot({ path: `${OUT}/v10-4-change-mid.png`, fullPage: false })

await new Promise(r => setTimeout(r, 900))
await page.screenshot({ path: `${OUT}/v10-5-change.png`, fullPage: false })

await browser.close()
console.log('ok')
