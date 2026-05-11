import { useEffect, useRef } from 'react'
import styles from './PixelDiffusion.module.css'

/**
 * Pixel-diffusion transition between the cinematic hero and the paper Issue.
 *
 * The section is taller than the viewport. Inside it a canvas is pinned
 * (sticky) and a scroll-driven progress 0→1 sweeps through a discrete
 * reverse-diffusion: each cell of a coarse pixel grid has a per-cell
 * "reveal time"; cells flip from noisy hero-indigo to paper #F4EFE6
 * as progress crosses their threshold.
 *
 * Form = content: the transition is literally a sampler trajectory.
 * What disappears is noise, what arrives is paper.
 */
export default function PixelDiffusion() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const section = sectionRef.current
    if (!canvas || !section) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    const CELL = 16          // CSS px per cell (chunky pixel-art feel)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    type Cell = {
      reveal: number
      seed: number
      tR: number
      tG: number
      tB: number
    }
    let cells: Cell[] = []
    let cols = 0
    let rows = 0
    let W = 0
    let H = 0

    /** Recompute grid + target colours from a 1:1 offscreen canvas. */
    const buildGrid = () => {
      W = window.innerWidth
      H = window.innerHeight
      canvas.width = Math.max(1, Math.floor(W * dpr))
      canvas.height = Math.max(1, Math.floor(H * dpr))
      canvas.style.width = W + 'px'
      canvas.style.height = H + 'px'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // chunky neighbourhood smoothing off
      ctx.imageSmoothingEnabled = false

      cols = Math.ceil(W / CELL)
      rows = Math.ceil(H / CELL)

      // offscreen target colours — paper background + cinnabar word
      // emerging mid-flight
      const off = document.createElement('canvas')
      off.width = cols
      off.height = rows
      const oc = off.getContext('2d')!
      oc.imageSmoothingEnabled = false
      oc.fillStyle = '#F4EFE6'
      oc.fillRect(0, 0, cols, rows)

      // subtle paper grain in the target
      const grain = oc.getImageData(0, 0, cols, rows)
      for (let i = 0; i < grain.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 8
        grain.data[i]     = Math.max(0, Math.min(255, grain.data[i] + n))
        grain.data[i + 1] = Math.max(0, Math.min(255, grain.data[i + 1] + n))
        grain.data[i + 2] = Math.max(0, Math.min(255, grain.data[i + 2] + n))
      }
      oc.putImageData(grain, 0, 0)

      // central word
      oc.fillStyle = '#B0301C'
      oc.textBaseline = 'middle'
      oc.textAlign = 'center'
      const fontPx = Math.max(7, Math.floor(rows * 0.18))
      oc.font = `700 ${fontPx}px Inter, system-ui, sans-serif`
      oc.fillText('ISSUE  Nº  01', cols / 2, rows / 2 - 1)
      // sub-caption underneath
      oc.fillStyle = '#7C766C'
      const subPx = Math.max(5, Math.floor(rows * 0.07))
      oc.font = `500 ${subPx}px Inter, sans-serif`
      oc.fillText('SPRING  2026', cols / 2, rows / 2 + Math.floor(fontPx * 0.75))

      const data = oc.getImageData(0, 0, cols, rows).data

      cells = new Array(cols * rows)
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4
          // Reveal order is mostly random but with a slight bias from the
          // centre outward — gives a faint "core resolves first" feel.
          const cx = cols / 2
          const cy = rows / 2
          const d = Math.hypot(x - cx, y - cy) / Math.hypot(cx, cy)
          const reveal = Math.max(0, Math.min(1,
            d * 0.45 + Math.random() * 0.75
          ))
          cells[y * cols + x] = {
            reveal,
            seed: Math.random() * 1000,
            tR: data[i],
            tG: data[i + 1],
            tB: data[i + 2]
          }
        }
      }
    }
    buildGrid()

    let raf = 0
    let alive = true

    // Hero noise palette — used during the σ-high phase
    const HERO_R = 18
    const HERO_G = 16
    const HERO_B = 44

    const tick = () => {
      if (!alive) return
      const t = performance.now() / 1000

      // Compute progress from section's vertical position. We start at
      // progress=0 when the section top hits viewport top, and reach
      // progress=1 when its bottom hits viewport bottom.
      const rect = section.getBoundingClientRect()
      const total = rect.height - H
      let progress = 0
      if (total > 0) {
        progress = Math.max(0, Math.min(1, -rect.top / total))
      }

      // sigma — high before reveal, low after
      // schedule: cosine, faster at the ends
      const sigma = Math.cos(progress * Math.PI) * 0.5 + 0.5

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const c = cells[y * cols + x]

          // local reveal factor — 0 noise, 1 fully target
          const localP = (progress - c.reveal + 0.18) / 0.32
          const reveal = Math.max(0, Math.min(1, localP))

          // animated noise — wave through seed + time for liveliness
          const n1 = Math.sin(c.seed + t * 1.3) * 0.5 + 0.5
          const n2 = Math.sin(c.seed * 1.7 + t * 0.9) * 0.5 + 0.5

          // noisy colour: indigo with slight rust flicker (sub-1% chance
          // to glow rust → echoes hero particles peeking through)
          const flickRust = (Math.sin(c.seed * 3.1 + t * 2.0) > 0.985) ? 1 : 0
          let nR = HERO_R + n1 * 38 + flickRust * 90
          let nG = HERO_G + n2 * 22 + flickRust * 38
          let nB = HERO_B + n1 * 50 + flickRust * 18

          // global brightness driven by sigma — the noise field dims
          // overall as we approach progress=1 (like σ→0)
          nR *= (0.6 + sigma * 0.8)
          nG *= (0.6 + sigma * 0.8)
          nB *= (0.6 + sigma * 0.8)

          // mix toward target
          const r = nR * (1 - reveal) + c.tR * reveal
          const g = nG * (1 - reveal) + c.tG * reveal
          const b = nB * (1 - reveal) + c.tB * reveal

          ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL)
        }
      }

      // sigma readout — tiny live label at bottom-left, drawn as text
      const labelOp = Math.min(1, progress * 1.4)
      ctx.fillStyle = `rgba(176, 48, 28, ${labelOp})`
      ctx.font = '500 11px "JetBrains Mono", monospace'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText(
        `// reverse diffusion · σ ${sigma.toFixed(2)} · step ${Math.round(progress * 50)} / 50`,
        24, H - 24
      )

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    const onResize = () => buildGrid()
    window.addEventListener('resize', onResize, { passive: true })

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <section ref={sectionRef} className={styles.section} aria-hidden="true">
      <div ref={stickyRef} className={styles.sticky}>
        <canvas ref={canvasRef} className={styles.canvas} />
      </div>
    </section>
  )
}
