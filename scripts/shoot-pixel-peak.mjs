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

// Hero is 100vh = 900px. PixelDiffusion section is 180vh = 1620px.
// Sticky range inside: rect.top goes from 0 to -(180vh - 100vh) = -720
// progress p = -rect.top / 720
// To target p=0.20, 0.40, 0.55 (peak), 0.70, 0.90:
const vh = 900
const sectionTotal = vh * 0.8  // 720
const heroH = vh

const shots = [
  { name: 'p020', p: 0.20 },
  { name: 'p040', p: 0.40 },
  { name: 'p055', p: 0.55 },   // peak
  { name: 'p070', p: 0.70 },
  { name: 'p090', p: 0.90 }
]

for (const s of shots) {
  const y = heroH + s.p * sectionTotal
  await page.evaluate((y) => window.scrollTo(0, y), y)
  await new Promise(r => setTimeout(r, 800))
  await page.screenshot({ path: `${OUT}/px-${s.name}.png`, fullPage: false })
}

await browser.close()
console.log('ok')
