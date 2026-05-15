import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = process.env.URL || 'http://127.0.0.1:5173/'
const OUT = '.preview/butterfly-debug'
mkdirSync(OUT, { recursive: true })

const FLAP = Math.PI / 2

const VIEWS = [
  { name: 'top',    yaw: 0,            pitch:  Math.PI / 2, roll: 0 },
  { name: 'bottom', yaw: 0,            pitch: -Math.PI / 2, roll: 0 },
  { name: 'front',  yaw: 0,            pitch:  0,           roll: 0 },
  { name: 'back',   yaw: Math.PI,      pitch:  0,           roll: 0 },
  { name: 'left',   yaw:  Math.PI / 2, pitch:  0,           roll: 0 },
  { name: 'right',  yaw: -Math.PI / 2, pitch:  0,           roll: 0 }
]

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  defaultViewport: { width: 1024, height: 1024, deviceScaleFactor: 1 },
  args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--ignore-gpu-blocklist']
})

for (const v of VIEWS) {
  const page = await browser.newPage()
  const params = new URLSearchParams({
    debug: 'butterfly',
    yaw:   String(v.yaw),
    pitch: String(v.pitch),
    roll:  String(v.roll),
    flap:  String(FLAP)
  })
  const url = BASE + '?' + params.toString()
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  // allow engine boot + a few frames for the pose to render
  await new Promise(r => setTimeout(r, 1800))
  const file = `${OUT}/${v.name}.png`
  await page.screenshot({ path: file, fullPage: false })
  console.log('wrote', file)
  await page.close()
}

await browser.close()
console.log('done')
