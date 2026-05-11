import { useEffect, useRef } from 'react'
import styles from './PixelDiffusion.module.css'

/**
 * Pixel transition between hero (dark) and Issue (paper).
 *
 * Performance-first rewrite:
 *   • One ImageData buffer per frame, populated via Uint32Array.fill.
 *     Zero canvas API calls in the inner loop, zero string allocation.
 *     A 1px-cell frame fills ~1.3M pixels via SIMD-fast Uint32 fills.
 *   • The /02 chapter mark is pre-rendered to an offscreen canvas
 *     once at resize, then composited per frame with a cheap globalAlpha
 *     drawImage rather than fillText.
 *   • canvas is rendered at devicePixel ratio 1 (transition is pixel
 *     art — retina sharpness would be a contradiction in terms).
 *
 * The vertical hero→paper gradient is invariant. Cell size jumps
 * between 9 discrete steps along a non-symmetric curve peaking at
 * p≈0.55. Top of canvas always reads as hero indigo, bottom always
 * as paper.
 */

const STEPS = [1, 2, 4, 7, 12, 20, 32, 44, 56]

type Stop = { y: number; r: number; g: number; b: number }
const GRAD: Stop[] = [
  { y: 0.00, r: 0x05, g: 0x05, b: 0x14 },
  { y: 0.28, r: 0x1d, g: 0x16, b: 0x32 },
  { y: 0.50, r: 0x5a, g: 0x4a, b: 0x52 },
  { y: 0.74, r: 0xa8, g: 0x9c, b: 0x8e },
  { y: 1.00, r: 0xf4, g: 0xef, b: 0xe6 }
]

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

function sampleGradient(yNorm: number, out: [number, number, number]): void {
  for (let i = 0; i < GRAD.length - 1; i++) {
    const a = GRAD[i]
    const b = GRAD[i + 1]
    if (yNorm <= b.y) {
      const t = (yNorm - a.y) / (b.y - a.y)
      const e = smoothstep(Math.max(0, Math.min(1, t)))
      out[0] = a.r + (b.r - a.r) * e
      out[1] = a.g + (b.g - a.g) * e
      out[2] = a.b + (b.b - a.b) * e
      return
    }
  }
  const last = GRAD[GRAD.length - 1]
  out[0] = last.r; out[1] = last.g; out[2] = last.b
}

/** Pack RGB into ABGR Uint32 (little-endian RGBA layout in ImageData). */
function packU32(r: number, g: number, b: number): number {
  return ((0xff << 24) | (b << 16) | (g << 8) | r) >>> 0
}

export default function PixelDiffusion() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const section = sectionRef.current
    if (!canvas || !section) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    let W = 0
    let H = 0
    let imageData: ImageData
    let u32: Uint32Array

    // ===== offscreen "/02" anchor — pre-rasterised once per resize =====
    const overlay = document.createElement('canvas')
    const overlayCtx = overlay.getContext('2d')!

    const buildOverlay = () => {
      overlay.width = W
      overlay.height = H
      overlayCtx.clearRect(0, 0, W, H)
      overlayCtx.fillStyle = 'rgb(176, 48, 28)'        // cinnabar
      overlayCtx.font = `500 ${Math.floor(H * 0.18)}px "Fraunces", Georgia, serif`
      overlayCtx.textAlign = 'center'
      overlayCtx.textBaseline = 'middle'
      overlayCtx.fillText('/ 02', W / 2, H * 0.5)
    }

    const resize = () => {
      // dpr=1 deliberate: this section *is* pixel art, retina is moot
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = W
      canvas.height = H
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.imageSmoothingEnabled = false
      imageData = ctx.createImageData(W, H)
      u32 = new Uint32Array(imageData.data.buffer)
      buildOverlay()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(document.documentElement)

    // ===== pre-computed gradient: one colour per row of pixel y =====
    // Looking up sampleGradient(y/H) inside the hot loop would burn
    // millions of branch evals; cache the gradient per pixel row.
    let rowR = new Float32Array(0)
    let rowG = new Float32Array(0)
    let rowB = new Float32Array(0)

    const ensureRowCache = () => {
      if (rowR.length !== H) {
        rowR = new Float32Array(H)
        rowG = new Float32Array(H)
        rowB = new Float32Array(H)
        const tmp: [number, number, number] = [0, 0, 0]
        for (let y = 0; y < H; y++) {
          sampleGradient(y / (H - 1), tmp)
          rowR[y] = tmp[0]
          rowG[y] = tmp[1]
          rowB[y] = tmp[2]
        }
      }
    }
    ensureRowCache()

    // anchor band clamps — recomputed per resize
    const anchorRowsTop = () => Math.floor(H * 0.10)
    const anchorRowsBot = () => Math.floor(H * 0.88)

    let raf = 0
    let alive = true
    let inView = true   // assume so until IO says otherwise; flips to false on mount before IO fires

    // Suspend the RAF loop entirely when this section is off-screen.
    // Without this, the loop keeps writing W×H Uint32 every frame even
    // while the user is reading the hero or the Issue — burning ~20-30%
    // of a core for invisible work. This is the main lag root cause.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const next = e.isIntersecting
          if (next && !inView) {
            // returning into view — kick the loop back to life
            inView = true
            raf = requestAnimationFrame(tick)
          } else if (!next && inView) {
            inView = false
            cancelAnimationFrame(raf)
            raf = 0
          }
        }
      },
      { rootMargin: '120px' }  // start a touch before/after the boundary
    )
    io.observe(section)

    const tick = () => {
      if (!alive || !inView) return
      const tSec = performance.now() / 1000

      const rect = section.getBoundingClientRect()
      const total = rect.height - H
      let p = 0
      if (total > 0) p = Math.max(0, Math.min(1, -rect.top / total))

      const pSkew = Math.pow(p, 0.85)
      const curveP = Math.pow(Math.sin(Math.PI * pSkew), 2.4)
      const idx = Math.round(curveP * (STEPS.length - 1))
      const cell = STEPS[idx]

      ensureRowCache()
      const topAnchor = anchorRowsTop()
      const botAnchor = anchorRowsBot()

      // ============ FILL ImageData ============

      const cols = Math.ceil(W / cell)
      const rows = Math.ceil(H / cell)

      // For each cell row: sample colour at cell centre (one row of cells
      // share base colour), then iterate columns to add jitter/sparks,
      // then write a rectangle of pixels via Uint32Array.fill.
      const sparksActive = (cell >= 8) && (p < 0.5)

      for (let row = 0; row < rows; row++) {
        const cy = row * cell
        const centreY = Math.min(H - 1, cy + (cell >> 1))

        const baseR = rowR[centreY]
        const baseG = rowG[centreY]
        const baseB = rowB[centreY]

        // jitter is per cell — stable across frames so cells don't shimmer
        // (compute once per cell, fill the whole cell square with it)
        const rowJitterBase = ((row * 13 + 7) % 11) - 5   // -5..+5

        // top / bottom anchor — force these rows to clean hero/paper
        const inTopAnchor = centreY < topAnchor
        const inBotAnchor = centreY >= botAnchor

        for (let col = 0; col < cols; col++) {
          const cx = col * cell

          // luminance jitter
          const h = ((col * 19 + row * 31 + 11) % 17)
          let lum = (h / 17 - 0.5) * 6 + rowJitterBase * 0.4

          let r = baseR + lum
          let g = baseG + lum
          let b = baseB + lum

          if (inTopAnchor) {
            const k = 1 - centreY / topAnchor    // 1 at top, 0 at end of band
            r = r * (1 - k) + 5 * k
            g = g * (1 - k) + 5 * k
            b = b * (1 - k) + 20 * k
          } else if (inBotAnchor) {
            const k = (centreY - botAnchor) / (H - botAnchor)
            r = r * (1 - k) + 244 * k
            g = g * (1 - k) + 239 * k
            b = b * (1 - k) + 230 * k
          }

          // hero particle echo in upper third, large cells, early progress
          if (sparksActive && centreY < H * 0.42) {
            const seed = ((col * 73856093) ^ (row * 19349663)) >>> 0
            const sparkPhase = Math.sin(seed + tSec * 0.7) * 0.5 + 0.5
            if (sparkPhase > 0.985) {
              r = 217; g = 119; b = 87
            } else if (sparkPhase > 0.97) {
              r = 167; g = 139; b = 255
            }
          }

          // clamp + pack
          const rr = r < 0 ? 0 : r > 255 ? 255 : r | 0
          const gg = g < 0 ? 0 : g > 255 ? 255 : g | 0
          const bb = b < 0 ? 0 : b > 255 ? 255 : b | 0
          const c32 = packU32(rr, gg, bb)

          // fill the cell rectangle in the Uint32Array
          const x0 = cx
          const x1 = Math.min(W, cx + cell)
          const y0 = cy
          const y1 = Math.min(H, cy + cell)
          const cellW = x1 - x0

          for (let py = y0; py < y1; py++) {
            const start = py * W + x0
            u32.fill(c32, start, start + cellW)
          }
        }
      }

      ctx.putImageData(imageData, 0, 0)

      // ===== /02 anchor =====
      if (curveP > 0.6) {
        const labelOp = Math.min(1, (curveP - 0.6) / 0.4) * 0.32
        ctx.globalAlpha = labelOp
        ctx.drawImage(overlay, 0, 0)
        ctx.globalAlpha = 1
      }

      // HUD (direct DOM, no React)
      if (hudRef.current) {
        const sigma = (1 - curveP).toFixed(2)
        hudRef.current.textContent =
          `// cell ${cell}px · step ${idx + 1}/${STEPS.length} · σ ${sigma} · p ${p.toFixed(2)}`
      }

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  return (
    <section ref={sectionRef} className={styles.section} aria-hidden="true">
      <div className={styles.sticky}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div ref={hudRef} className={styles.hud} />
      </div>
    </section>
  )
}
