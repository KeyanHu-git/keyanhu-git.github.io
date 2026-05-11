import { useEffect, useRef } from 'react'
import { initParticles } from '../lib/particles'
import { useSceneStore } from '../lib/sceneStore'
import { pickActiveHeading } from '../lib/particleHeadings'
import styles from './BackgroundScene.module.css'

/**
 * Fixed dark backdrop + particle canvas. Particles only render meaningfully
 * during the hero — both the canvas and its dark backdrop fade out as the
 * user scrolls into the paper-coloured Issue below.
 */
export default function BackgroundScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    const handle = initParticles(canvasRef.current)
    useSceneStore.setHandle(handle)
    return () => {
      handle.dispose()
      useSceneStore.setHandle(null)
    }
  }, [])

  // scroll velocity for lateral wind
  useEffect(() => {
    let lastY = window.scrollY
    let lastT = performance.now()
    const onScroll = () => {
      const now = performance.now()
      const dt = Math.max(1, now - lastT)
      const dy = window.scrollY - lastY
      lastT = now
      lastY = window.scrollY
      const vel = (dy / dt) * 14
      useSceneStore.getState().handle?.setScrollVelocity(vel)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    const idleId = setInterval(() => {
      useSceneStore.getState().handle?.setScrollVelocity(0)
    }, 200)
    return () => {
      window.removeEventListener('scroll', onScroll)
      clearInterval(idleId)
    }
  }, [])

  // scroll-driven backdrop + canvas fade — particles vanish once we leave
  // the hero. Steeper curve than before: fully out by 45% of viewport.
  // Additionally: when fully out, suspend the RAF loop entirely.
  useEffect(() => {
    let lastActive = true
    const onScroll = () => {
      const y = window.scrollY
      const h = window.innerHeight
      const vis = Math.max(0, Math.min(1, 1 - (y - h * 0.05) / (h * 0.40)))
      const handle = useSceneStore.getState().handle
      handle?.setVisibility(vis)
      if (wrapRef.current) {
        const wrapOp = Math.max(0, Math.min(1, 1 - (y - h * 0.08) / (h * 0.55)))
        wrapRef.current.style.opacity = String(wrapOp)
      }
      // suspend the engine once well past hero
      const shouldBeActive = vis > 0.02
      if (shouldBeActive !== lastActive) {
        lastActive = shouldBeActive
        handle?.setActive(shouldBeActive)
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // active heading resolver
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const { reg, weight } = pickActiveHeading()
      const handle = useSceneStore.getState().handle
      if (!handle) {
        raf = requestAnimationFrame(tick)
        return
      }
      if (reg) {
        const field = reg.getField()
        const center = reg.getCenter()
        const ownBind = reg.getBind()
        handle.setStage({
          field,
          cx: center.x,
          cy: center.y,
          bind: ownBind * weight
        })
      } else {
        handle.setStage({ bind: 0 })
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div ref={wrapRef} className={styles.wrap} aria-hidden="true">
      <div className={styles.backdrop} />
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  )
}
