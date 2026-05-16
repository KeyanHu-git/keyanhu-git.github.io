import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = process.env.URL || 'http://127.0.0.1:5173/'
const OUT = process.env.OUT || '.preview/butterfly-debug'
mkdirSync(OUT, { recursive: true })

const FLAP = Number.isFinite(Number(process.env.FLAP))
  ? Number(process.env.FLAP)
  : 0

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

const written = []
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
  written.push({ ...v, file })
  await page.close()
}

const sheet = await browser.newPage()
await sheet.setViewport({ width: 1536, height: 1110, deviceScaleFactor: 1 })
const cells = written.map((v) => {
  const src = `data:image/png;base64,${readFileSync(resolve(v.file)).toString('base64')}`
  return `
    <figure>
      <img src="${src}" />
      <figcaption>${v.name}</figcaption>
    </figure>
  `
}).join('')
await sheet.setContent(`
  <!doctype html>
  <html>
    <head>
      <style>
        * { box-sizing: border-box; }
        body {
          margin: 0;
          background: #050505;
          color: #d8d0ca;
          font: 22px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        }
        header {
          height: 70px;
          display: flex;
          align-items: center;
          padding: 0 28px;
          border-bottom: 1px solid #24201e;
          color: #f1ece8;
        }
        main {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
          padding: 12px;
        }
        figure {
          margin: 0;
          position: relative;
          background: #000;
          border: 1px solid #24201e;
          overflow: hidden;
        }
        img {
          display: block;
          width: 100%;
          aspect-ratio: 1 / 1;
          object-fit: cover;
        }
        figcaption {
          position: absolute;
          left: 12px;
          top: 10px;
          padding: 5px 8px;
          background: rgba(0, 0, 0, 0.62);
          color: #f6efe8;
          letter-spacing: 0;
        }
      </style>
    </head>
    <body>
      <header>butterfly debug views | flap=${FLAP.toFixed(3)} | ${BASE}</header>
      <main>${cells}</main>
    </body>
  </html>
`, { waitUntil: 'load' })
const sheetPath = `${OUT}/contact-sheet.png`
await sheet.screenshot({ path: sheetPath, fullPage: false })
console.log('wrote', sheetPath)
await sheet.close()

await browser.close()
console.log('done')
