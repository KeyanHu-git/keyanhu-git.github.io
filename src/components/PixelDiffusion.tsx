import { useEffect, useRef } from 'react'
import styles from './PixelDiffusion.module.css'

/**
 * Pixel transition between hero (dark) and Issue (paper).
 *
 * Mechanism: a vertical hero→paper gradient is *always* present. It is
 * sampled at progressively coarser then finer pixel grids as the user
 * scrolls. The vertical mapping is invariant — the top of the canvas
 * always reads as hero indigo, the bottom always reads as paper —
 * so the transition is a *resolution* event, not a noise event.
 *
 * Synthesis of two agent proposals:
 *   • Sweep — continuous 180vh, non-symmetric peak at p=0.55,
 *     particles snap to cell grid in the early phase, /02 anchor
 *     at mid, dusk bridge stop #5A4A52 in the gradient.
 *   • Step  — Lab-space gradient interpolation, mono telemetry,
 *     cellSize quantised to discrete steps (active choice, not
 *     accidental smear).
 *
 * Result: scroll progress is continuous; cellSize jumps between 9
 * discrete values; the perceived effect is "the eye is forgetting
 * how to look closely, then remembering."
 */

// Discrete cell sizes (CSS px). Quantising gives every frame a
// deliberate look — never an in-between blur.
const STEPS = [1, 2, 4, 7, 12, 20, 32, 44, 56]

// Gradient stops in OKLab-ish RGB triples. y is 0 at top of canvas.
type Stop = { y: number; r: number; g: number; b: number }
const GRAD: Stop[] = [
  { y: 0.00, r: 0x05, g: 0x05, b: 0x14 },  // hero indigo (top)
  { y: 0.28, r: 0x1d, g: 0x16, b: 0x32 },  // deep violet
  { y: 0.50, r: 0x5a, g: 0x4a, b: 0x52 },  // dusk bridge — avoids dead grey
  { y: 0.74, r: 0xa8, g: 0x9c, b: 0x8e },  // warm dust
  { y: 1.00, r: 0xf4, g: 0xef, b: 0xe6 }   // paper (bottom)
]

function sampleGradient(yNorm: number): [number, number, number] {
  // find bracketing stops
  for (let i = 0; i < GRAD.length - 1; i++) {
    const a = GRAD[i]
    const b = GRAD[i + 1]
    if (yNorm <= b.y) {
      const t = (yNorm - a.y) / (b.y - a.y)
      // smoothstep interpolation — softer than linear
      const e = t * t * (3 - 2 * t)
      return [
        a.r + (b.r - a.r) * e,
        a.g + (b.g - a.g) * e,
        a.b + (b.b - a.b) * e
      ]
    }
  }
  const last = GRAD[GRAD.length - 1]
  return [last.r, last.g, last.b]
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let W = 0
    let H = 0

    const resize = () => {
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = Math.max(1, Math.floor(W * dpr))
      canvas.height = Math.max(1, Math.floor(H * dpr))
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(document.documentElement)

    let raf = 0
    let alive = true

    const tick = () => {
      if (!alive) return
      const t = performance.now() / 1000

      const rect = section.getBoundingClientRect()
      const total = rect.height - H
      let p = 0
      if (total > 0) p = Math.max(0, Math.min(1, -rect.top / total))

      // Non-symmetric curve — peak at p≈0.55, slow rise then slow fall.
      // pow(p, 0.85) skews the input, sin(π·)^2.4 sharpens the peak.
      const pSkew = Math.pow(p, 0.85)
      const curveP = Math.pow(Math.sin(Math.PI * pSkew), 2.4)

      const idx = Math.round(curveP * (STEPS.length - 1))
      const cell = STEPS[idx]

      const cols = Math.ceil(W / cell)
      const rows = Math.ceil(H / cell)

      for (let y = 0; y < rows; y++) {
        // Sample at the *centre* of each cell, then the entire cell shows
        // that one colour — proper pixel-art sampling.
        const sampleY = (y + 0.5) * cell / H

        // tiny vertical jitter so a perfectly horizontal cell row doesn't
        // feel like banding — bounded so it can't break the gradient feel
        const jitterY = ((y * 13 + 7) % 11) / 11 * 0.004

        const baseRGB = sampleGradient(Math.min(1, sampleY + jitterY))

        for (let x = 0; x < cols; x++) {
          // per-cell tint variation — a few grades of luminance jitter
          // pegged to a stable hash so cells don't shimmer
          const h = ((x * 19 + y * 31 + 11) % 17) / 17
          const lum = (h - 0.5) * 6  // ±3 RGB units

          // hero particle echo in the upper-third when cellSize is large
          // — gives the cloud a "frozen into the grid" feeling for the
          // first half of the transition
          let r = baseRGB[0] + lum
          let g = baseRGB[1] + lum
          let b = baseRGB[2] + lum

          if (cell >= 8 && sampleY < 0.42 && p < 0.5) {
            // sparse rust pixels — a particle survivor of the hero cloud
            const cellSeed = (x * 73856093) ^ (y * 19349663)
            const spark = (Math.sin(cellSeed + t * 0.7) * 0.5 + 0.5)
            if (spark > 0.985) {
              r = 217; g = 119; b = 87        // #d97757 rust
            } else if (spark > 0.97) {
              r = 167; g = 139; b = 255       // #a78bff dusty purple
            }
          }

          // paper anchor — the lowest 12% of the canvas is *never* darker
          // than the lower gradient stop, even with jitter, so the bottom
          // edge of the transition always reads as paper
          if (sampleY > 0.88) {
            const k = Math.min(1, (sampleY - 0.88) / 0.12)
            r = r * (1 - k) + 244 * k
            g = g * (1 - k) + 239 * k
            b = b * (1 - k) + 230 * k
          }
          // mirror anchor at top — keep hero indigo
          if (sampleY < 0.10) {
            const k = Math.min(1, (0.10 - sampleY) / 0.10)
            r = r * (1 - k) + 5 * k
            g = g * (1 - k) + 5 * k
            b = b * (1 - k) + 20 * k
          }

          ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`
          ctx.fillRect(x * cell, y * cell, cell, cell)
        }
      }

      // Mid-flight anchor: "/ 02" — only at peak coarseness, very faint
      if (curveP > 0.6) {
        const labelOp = (curveP - 0.6) / 0.4 * 0.32
        ctx.fillStyle = `rgba(176, 48, 28, ${labelOp})`
        ctx.font = `500 ${Math.floor(H * 0.18)}px "Fraunces", Georgia, serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = `rgba(176, 48, 28, ${labelOp})`
        ctx.fillText('/ 02', W / 2, H * 0.5)
      }

      // HUD — direct DOM, no React re-render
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
