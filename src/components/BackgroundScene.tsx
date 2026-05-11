import { useEffect, useRef } from 'react'
import { initParticles } from '../lib/particles'
import { useSceneStore } from '../lib/sceneStore'
import { pickActiveHeading } from '../lib/particleHeadings'
import styles from './BackgroundScene.module.css'

/**
 * Single fixed canvas. Particle engine only — no shader.
 * The dark backdrop is just CSS; the visual energy is the particle cloud.
 */
export default function BackgroundScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    const handle = initParticles(canvasRef.current)
    useSceneStore.setHandle(handle)
    return () => {
      handle.dispose()
      useSceneStore.setHandle(null)
    }
  }, [])

  // scroll velocity → lateral particle wind
  useEffect(() => {
    let lastY = window.scrollY
    let lastT = performance.now()
    const onScroll = () => {
      const now = performance.now()
      const dt = Math.max(1, now - lastT)
      const dy = window.scrollY - lastY
      lastT = now
      lastY = window.scrollY
      const vel = (dy / dt) * 14   // px per frame at 60fps
      useSceneStore.getState().handle?.setScrollVelocity(vel)
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    // decay scroll velocity when idle
    const idleId = setInterval(() => {
      useSceneStore.getState().handle?.setScrollVelocity(0)
    }, 200)
    return () => {
      window.removeEventListener('scroll', onScroll)
      clearInterval(idleId)
    }
  }, [])

  // active heading resolver: ticks every animation frame, pushes the
  // dominant section's field onto the particle stage. This is the
  // "scroll = distribution transfer" loop.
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
    <>
      <div className={styles.backdrop} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
    </>
  )
}
