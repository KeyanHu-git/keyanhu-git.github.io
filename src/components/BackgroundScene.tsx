import { useEffect, useRef } from 'react'
import { initParticles } from '../lib/particles'
import { useSceneStore } from '../lib/sceneStore'
import { pickActiveHeading } from '../lib/particleHeadings'
import styles from './BackgroundScene.module.css'

/**
 * Fixed dark backdrop + particle canvas, present for the entire page.
 * The cloud follows whichever heading is currently active in viewport;
 * a separate ticker drives that resolution.
 *
 * Visibility stays at 1 throughout — there is no paper-coloured second
 * register any more, so no fade-out curve is needed. We do still listen
 * for the document being entirely scrolled away (or hidden tab) to
 * suspend the RAF loop, keeping CPU at idle when the page isn't on
 * screen.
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

  // scroll velocity → lateral wind
  useEffect(() => {
    let lastY = window.scrollY
    let lastT = performance.now()
    const onScroll = () => {
      const now = performance.now()
      const dt = Math.max(1, now - lastT)
      const dy = window.scrollY - lastY
      lastT = now; lastY = window.scrollY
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

  // pause RAF when the tab is hidden
  useEffect(() => {
    const onVis = () => {
      const handle = useSceneStore.getState().handle
      handle?.setActive(!document.hidden)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // active heading resolver — runs every animation frame, picks the
  // section most centred in viewport and hands its target field +
  // anchor to the particle engine.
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
