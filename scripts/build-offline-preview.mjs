import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distRoot = join(projectRoot, 'dist')
const outputRoot = join(projectRoot, '.preview', 'offline')
const outputPath = join(outputRoot, 'index.html')

let html = await readFile(join(distRoot, 'index.html'), 'utf8')

const scriptMatch = html.match(
  /<script type="module" crossorigin src="([^"]+)"><\/script>/
)
const styleMatch = html.match(
  /<link rel="stylesheet" crossorigin href="([^"]+)">/
)

if (!scriptMatch || !styleMatch) {
  throw new Error('Unable to locate Vite assets in dist/index.html')
}

const assetPath = (urlPath) =>
  join(distRoot, urlPath.replace(/^\/personal-website\//, ''))

let script = await readFile(assetPath(scriptMatch[1]), 'utf8')
const style = await readFile(assetPath(styleMatch[1]), 'utf8')
const portrait = await readFile(
  join(distRoot, 'images', 'photo_navy_casual.png')
)
const portraitDataUrl = `data:image/png;base64,${portrait.toString('base64')}`

script = script
  .replaceAll(
    '/personal-website/images/photo_navy_casual.png',
    portraitDataUrl
  )
  .replaceAll('</script', '<\\/script')

const loadingMarkup = `
    <div id="offline-preview-status" role="status">
      <span>assembling the particle field</span>
      <small>约 3 秒后点击任意位置进入</small>
    </div>`

const loadingStyle = `
      #offline-preview-status {
        position: fixed;
        left: 32px;
        bottom: 28px;
        z-index: 99;
        display: grid;
        gap: 3px;
        color: rgba(240, 238, 233, 0.72);
        font: 500 10px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        pointer-events: none;
        animation: offline-status-pulse 1.8s ease-in-out infinite;
      }
      #offline-preview-status small {
        color: rgba(240, 238, 233, 0.36);
        font: inherit;
        letter-spacing: 0.08em;
        text-transform: none;
      }
      @keyframes offline-status-pulse {
        50% { opacity: 0.48; }
      }
`

const loadingScript = `
      window.setTimeout(() => {
        document.getElementById('offline-preview-status')?.remove()
      }, 4200)
`

html = html
  .replace(
    styleMatch[0],
    () => `<style>${style.replaceAll('</style', '<\\/style')}${loadingStyle}</style>`
  )
  .replace(scriptMatch[0], () => `<script type="module">${script}</script>`)
  .replace('<div id="root"></div>', () => `<div id="root"></div>${loadingMarkup}`)
  .replace('</body>', () => `<script>${loadingScript}</script>\n  </body>`)

await mkdir(outputRoot, { recursive: true })
await writeFile(outputPath, html, 'utf8')

console.log(outputPath)
