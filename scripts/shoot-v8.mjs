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

// hero settled
await page.screenshot({ path: `${OUT}/v8-1-hero.png`, fullPage: false })

// each particle section — scroll to its sticky region centre
for (const [name, id] of [
  ['discriminative', 'work-01'],
  ['change', 'work-02'],
  ['boundaries', 'about']
]) {
  await page.evaluate((id) => {
    const el = document.getElementById(id)
    if (!el) return
    const rect = el.getBoundingClientRect()
    // bring the sticky band into view — scroll so the section's
    // bounding rect top sits at viewport top + (half its height
    // remaining over the sticky bar's centre)
    window.scrollTo(0, window.scrollY + rect.top + 200)
  }, id)
  await new Promise(r => setTimeout(r, 1800))
  await page.screenshot({ path: `${OUT}/v8-${name}.png`, fullPage: false })
}

// footer
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await new Promise(r => setTimeout(r, 1000))
await page.screenshot({ path: `${OUT}/v8-footer.png`, fullPage: false })

await browser.close()
console.log('ok')
