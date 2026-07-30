import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const OUT = '.preview/about'
mkdirSync(OUT, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: EDGE, headless: 'new',
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1.25 },
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--ignore-gpu-blocklist']
})
const page = await browser.newPage()
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
await new Promise(r => setTimeout(r, 4300))
await page.mouse.click(720, 330)             // enter (home)
await new Promise(r => setTimeout(r, 2600))

// → earth observation first
await page.evaluate(() => document.querySelectorAll('nav button')[2].click())
await new Promise(r => setTimeout(r, 3200))

// → about : capture mid-dissolve then settled nebula
await page.evaluate(() => document.querySelectorAll('nav button')[3].click())
await new Promise(r => setTimeout(r, 700))
await page.screenshot({ path: `${OUT}/1-dissolve-mid.png` })
await new Promise(r => setTimeout(r, 1600))
await page.screenshot({ path: `${OUT}/2-about-nebula.png` })
await new Promise(r => setTimeout(r, 1500))
await page.screenshot({ path: `${OUT}/3-about-settled.png` })

// about → home : the nebula re-condenses into "Keyan Hu"
await page.evaluate(() => document.querySelectorAll('nav button')[0].click())
await new Promise(r => setTimeout(r, 800))
await page.screenshot({ path: `${OUT}/4-reform-mid.png` })
await new Promise(r => setTimeout(r, 1700))
await page.screenshot({ path: `${OUT}/5-home-reformed.png` })

await browser.close()
console.log('done')
