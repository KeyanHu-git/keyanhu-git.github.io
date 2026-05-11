import { useEffect, useRef, useState } from 'react'
import styles from './LatentOrb.module.css'

/**
 * Latent Orb — the AI presence.
 *
 * Visual only for v1: warm-rust core (#D97757) + ~1500 particles that orbit
 * along a 2-D latent flow field. Idle animation; state machine
 * (listening / thinking / speaking) hooks in when the API endpoint lands.
 */

const PARTICLE_COUNT = 1500
const SIZE = 280
const CORE_COLOR: [number, number, number] = [0xd9, 0x77, 0x57]

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  a: number
  life: number
}

function spawnParticle(): Particle {
  const angle = Math.random() * Math.PI * 2
  const radius = 30 + Math.random() * 90
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    vx: 0,
    vy: 0,
    r: 0.5 + Math.random() * 1.4,
    a: 0.1 + Math.random() * 0.6,
    life: Math.random()
  }
}

// curl-ish flow: gives an organic orbiting drift instead of straight lines
function flow(x: number, y: number, t: number): [number, number] {
  const s = 0.012
  const k = 0.8
  const fx = Math.sin(y * s + t * 0.35) * k - x * 0.002
  const fy = -Math.cos(x * s + t * 0.27) * k - y * 0.002
  return [fx, fy]
}

export default function LatentOrb() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = SIZE * dpr
    canvas.height = SIZE * dpr
    ctx.scale(dpr, dpr)

    const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, spawnParticle)
    const cx = SIZE / 2
    const cy = SIZE / 2

    let running = true
    let rafId = 0
    const t0 = performance.now()

    const tick = () => {
      if (!running) return
      const t = (performance.now() - t0) / 1000

      // soft trail — partial clear rather than full clear
      ctx.fillStyle = 'rgba(5, 5, 20, 0.18)'
      ctx.fillRect(0, 0, SIZE, SIZE)

      // core glow
      const coreR = 26 + Math.sin(t * 0.7) * 2.2
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 2.4)
      grad.addColorStop(0, `rgba(${CORE_COLOR[0]},${CORE_COLOR[1]},${CORE_COLOR[2]},0.95)`)
      grad.addColorStop(0.4, `rgba(${CORE_COLOR[0]},${CORE_COLOR[1]},${CORE_COLOR[2]},0.30)`)
      grad.addColorStop(1, 'rgba(217,119,87,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(cx, cy, coreR * 2.4, 0, Math.PI * 2)
      ctx.fill()

      // particles
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        const [fx, fy] = flow(p.x, p.y, t)
        p.vx = p.vx * 0.92 + fx * 0.18
        p.vy = p.vy * 0.92 + fy * 0.18
        p.x += p.vx
        p.y += p.vy
        p.life += 0.006

        // recycle particles that drift too far or live too long
        const d = Math.hypot(p.x, p.y)
        if (d > 130 || p.life > 1) {
          Object.assign(p, spawnParticle())
        }

        const fade = 1 - p.life
        const alpha = p.a * fade
        // colour: hot near centre, dusty purple at periphery
        const tCol = Math.min(1, d / 100)
        const r = Math.round(217 * (1 - tCol) + 167 * tCol)
        const g = Math.round(119 * (1 - tCol) + 139 * tCol)
        const b = Math.round(87 * (1 - tCol) + 255 * tCol)
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`
        ctx.beginPath()
        ctx.arc(cx + p.x, cy + p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'

      rafId = requestAnimationFrame(tick)
    }
    tick()

    return () => {
      running = false
      cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div
      className={`${styles.orb} ${expanded ? styles.expanded : ''}`}
      role="region"
      aria-label="AI companion"
    >
      <button
        className={styles.canvasWrap}
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? 'collapse AI companion' : 'expand AI companion'}
      >
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      </button>

      {expanded && (
        <div className={styles.panel}>
          <p className={styles.panelHint}>
            <span className={styles.kbd}>esc</span>
            <span>to close</span>
          </p>
          <p className={styles.panelGreeting}>
            <em>Hi.</em> I’m an AI version of Keyan’s research persona.
            <br />
            The conversation interface is being wired up — back soon.
          </p>
          <button
            className={styles.panelClose}
            onClick={() => setExpanded(false)}
          >
            close
          </button>
        </div>
      )}
    </div>
  )
}
