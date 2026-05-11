/**
 * Particle transport engine.
 *
 *   "Generation is distribution transfer."
 *
 * The page has one visual: a cloud of ~3000 particles. They are sampled
 * from a uniform noise distribution; over time they are transported
 * toward a target distribution — the pixel positions of a text glyph
 * shape provided by `textTargets.buildTargetField`. After arrival the
 * particles release back to noise and the cycle restarts.
 *
 * This file owns nothing visual besides the particles themselves: the
 * backdrop is a near-solid dark, the entire "visual richness" comes
 * from particle behaviour.
 */

import type { TargetField } from './textTargets'

const COUNT = 4500

interface Particle {
  // position (CSS-px)
  x: number
  y: number
  // velocity
  vx: number
  vy: number
  // home / origin — drift centre when not bound to a target
  hx: number
  hy: number
  // target — null when wandering
  tx: number
  ty: number
  hasTarget: 0 | 1
  // age / phase
  bornAt: number
  // colour seed (0..1) — drives hue offset
  hueSeed: number
  // base size
  size: number
}

export interface ParticleStage {
  /** centre of the target field in CSS px (top-left of viewport) */
  cx: number
  cy: number
  /** scale of the convergence — 0 dispersed, 1 fully arrived */
  bind: number
  /** the target field — null = no target */
  field: TargetField | null
}

export interface ParticleHandle {
  setStage(s: Partial<ParticleStage>): void
  setScrollVelocity(dy: number): void
  setVisibility(v: number): void
  dispose(): void
}

const TWO_PI = Math.PI * 2

function pickHue(seed: number): [number, number, number] {
  // base = warm rust #d97757 (oklch ≈ 65% L, 0.13 C, 40°)
  // jitter a band of hues; energy bumps the L upward
  // (we approximate oklch → rgb via a small lookup so we don't pull oklab)
  const palette: [number, number, number][] = [
    [217, 119, 87],   // rust — base
    [231, 138, 96],   // warm orange tint
    [196,  98,  74],  // deeper rust
    [218, 140, 138],  // dusty rose
    [167, 139, 255],  // dusty purple
    [142, 124, 224],  // deeper purple
    [240, 234, 222],  // off-white cream
  ]
  const i = Math.min(palette.length - 1, Math.floor(seed * palette.length))
  return palette[i]
}

export function initParticles(canvas: HTMLCanvasElement): ParticleHandle {
  const ctx = canvas.getContext('2d', { alpha: false })!
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  let W = window.innerWidth
  let H = window.innerHeight

  const stage: ParticleStage = {
    cx: W / 2,
    cy: H * 0.42,
    bind: 0,
    field: null
  }
  let scrollVel = 0
  let visibility = 1       // 0 .. 1 — global alpha multiplier
  let visCur = 1
  let mouseX = -1e6
  let mouseY = -1e6

  const particles: Particle[] = []
  for (let i = 0; i < COUNT; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.6,
      vy: (Math.random() - 0.5) * 0.6,
      hx: Math.random() * W,
      hy: Math.random() * H,
      tx: 0,
      ty: 0,
      hasTarget: 0,
      bornAt: -Math.random() * 1000,
      hueSeed: Math.random(),
      size: 0.6 + Math.random() * 1.4
    })
  }

  const resize = () => {
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = Math.floor(W * dpr)
    canvas.height = Math.floor(H * dpr)
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    ctx.scale(dpr, dpr)
    // re-seed homes so the cloud refills the viewport
    for (const p of particles) {
      p.hx = Math.random() * W
      p.hy = Math.random() * H
    }
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(document.documentElement)

  const onMove = (e: MouseEvent) => {
    mouseX = e.clientX
    mouseY = e.clientY
  }
  window.addEventListener('mousemove', onMove, { passive: true })
  const onLeave = () => { mouseX = -1e6; mouseY = -1e6 }
  window.addEventListener('mouseleave', onLeave, { passive: true })

  // assign targets to a portion of particles based on bind ratio
  const reassignTargets = () => {
    const field = stage.field
    if (!field || field.points.length === 0) {
      for (const p of particles) p.hasTarget = 0
      return
    }
    const num = Math.floor(COUNT * 0.85)
    const fieldOriginX = stage.cx - field.width / 2
    const fieldOriginY = stage.cy - field.height / 2
    const total = field.points.length / 2
    for (let i = 0; i < particles.length; i++) {
      if (i < num) {
        const idx = Math.floor(Math.random() * total) * 2
        particles[i].tx = fieldOriginX + field.points[idx]
        particles[i].ty = fieldOriginY + field.points[idx + 1]
        particles[i].hasTarget = 1
      } else {
        particles[i].hasTarget = 0
      }
    }
  }

  let lastField: TargetField | null = null
  let lastCx = stage.cx
  let lastCy = stage.cy

  // smoothing for bind & scroll
  let bindCur = 0
  let scrollDriftX = 0   // smoothed horizontal drift from scroll velocity

  let raf = 0
  let running = true
  const t0 = performance.now()

  // curl-noise-ish: just two perpendicular sin fields. cheap.
  const flow = (x: number, y: number, t: number): [number, number] => {
    const a = 0.0035
    const fx = Math.sin(y * a + t * 0.4) - Math.cos(x * 0.0026 + t * 0.3) * 0.6
    const fy = -Math.cos(x * a + t * 0.35) + Math.sin(y * 0.0026 + t * 0.32) * 0.6
    return [fx, fy]
  }

  const render = () => {
    if (!running) return
    const t = (performance.now() - t0) / 1000

    // re-assign targets when stage changes (field or centre moved meaningfully)
    if (
      stage.field !== lastField ||
      Math.abs(stage.cx - lastCx) > 4 ||
      Math.abs(stage.cy - lastCy) > 4
    ) {
      lastField = stage.field
      lastCx = stage.cx
      lastCy = stage.cy
      reassignTargets()
    }

    bindCur += (stage.bind - bindCur) * 0.05
    scrollDriftX += (scrollVel * 0.18 - scrollDriftX) * 0.08
    visCur += (visibility - visCur) * 0.06

    // soft trail: partial fade, not full clear → gives motion paths
    // when visibility is low, fade more aggressively so old frames clear
    const trailAlpha = 0.16 + (1 - visCur) * 0.4
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = `rgba(5, 6, 18, ${trailAlpha})`
    ctx.fillRect(0, 0, W, H)

    ctx.globalCompositeOperation = 'lighter'

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]
      const [fx, fy] = flow(p.x, p.y, t)

      let ax: number, ay: number
      if (p.hasTarget && bindCur > 0.02) {
        // tighter pull when bind is near 1 — text gets crisp
        const dx = p.tx - p.x
        const dy = p.ty - p.y
        const stiff = 0.04 + bindCur * 0.025
        const targetForceX = dx * stiff
        const targetForceY = dy * stiff
        ax = targetForceX * bindCur + fx * (1 - bindCur) * 0.4
        ay = targetForceY * bindCur + fy * (1 - bindCur) * 0.4
      } else {
        // ambient drift around home
        const hx = (p.hx - p.x) * 0.0015
        const hy = (p.hy - p.y) * 0.0015
        ax = fx * 0.5 + hx
        ay = fy * 0.5 + hy
      }

      // scroll-driven lateral wind
      ax += scrollDriftX * 0.4

      // mouse interaction:
      //   • wandering particles → attracted (gentle suck)
      //   • bound particles near cursor → repulsed (cursor pushes letters
      //     apart — gives a tangible "sand-on-table" feel)
      const mdx = mouseX - p.x
      const mdy = mouseY - p.y
      const m2 = mdx * mdx + mdy * mdy
      if (m2 < 22000) {
        const inv = 1.0 / (m2 + 60)
        if (p.hasTarget && bindCur > 0.5) {
          // strong repulsion close, decays with distance
          ax -= mdx * inv * 65
          ay -= mdy * inv * 65
        } else {
          ax += mdx * inv * 22
          ay += mdy * inv * 22
        }
      }

      p.vx = p.vx * 0.92 + ax
      p.vy = p.vy * 0.92 + ay
      p.x += p.vx
      p.y += p.vy

      // wrap horizontally (so scroll wind doesn't drain the field)
      if (p.x < -30) p.x = W + 30
      if (p.x > W + 30) p.x = -30
      if (p.y < -30) p.y = H + 30
      if (p.y > H + 30) p.y = -30

      // colour + size
      const [r, g, b] = pickHue(p.hueSeed)

      // converged particles glow brighter
      let energy = 0.40
      let renderSize = p.size
      if (p.hasTarget) {
        const dx = p.tx - p.x
        const dy = p.ty - p.y
        const d2 = dx * dx + dy * dy
        const closeness = Math.exp(-d2 * 0.0015)  // 1 at d=0
        energy = 0.42 + 0.62 * closeness * bindCur
        // locked-in particles render slightly larger for legibility
        if (closeness > 0.8 && bindCur > 0.85) {
          renderSize = p.size * 1.25
        }
      }

      const a = Math.min(0.95, energy) * visCur
      if (a < 0.01) continue
      ctx.fillStyle = `rgba(${r},${g},${b},${a})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, renderSize, 0, TWO_PI)
      ctx.fill()
    }

    raf = requestAnimationFrame(render)
  }
  render()

  return {
    setStage(s) {
      if (s.cx !== undefined) stage.cx = s.cx
      if (s.cy !== undefined) stage.cy = s.cy
      if (s.bind !== undefined) stage.bind = s.bind
      if (s.field !== undefined) stage.field = s.field
    },
    setScrollVelocity(dy) { scrollVel = dy },
    setVisibility(v) { visibility = Math.max(0, Math.min(1, v)) },
    dispose() {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseleave', onLeave)
    }
  }
}
