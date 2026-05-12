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
await new Promise(r => setTimeout(r, 1800))
await page.screenshot({ path: `${OUT}/v9-1-home.png`, fullPage: false })

// click TOC entries
for (const [label, idx] of [['discriminative', 1], ['change', 2], ['about', 3]]) {
  await page.evaluate((i) => {
    const btns = document.querySelectorAll('nav button')
    ;(btns[i]).click()
  }, idx)
  await new Promise(r => setTimeout(r, 1200))   // wait for release+settle
  await page.screenshot({ path: `${OUT}/v9-${label}.png`, fullPage: false })
}

// mid-transition shot
await page.evaluate(() => {
  const btns = document.querySelectorAll('nav button')
  ;(btns[0]).click()
})
await new Promise(r => setTimeout(r, 180))
await page.screenshot({ path: `${OUT}/v9-mid-transition.png`, fullPage: false })

await browser.close()
console.log('ok')
