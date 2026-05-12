import { useEffect, useRef } from 'react'
import { initParticles } from '../lib/particles'
import { useSceneStore } from '../lib/sceneStore'
import { pageController } from '../lib/pageController'
import { ensureField, applyPage } from '../lib/particleField'
import styles from './BackgroundScene.module.css'

/**
 * Particle canvas plus the wiring that drives the cloud from the page
 * controller. The whole site is one page; this component is the only
 * thing that talks to the particle engine.
 *
 *   • idle      → bind = 1 on the current page's field
 *   • release   → bind ramps 1 → 0, particles disperse
 *   • settling  → field is now the new page; bind ramps 0 → 1
 *
 * A `wheel` listener also lives here so scroll speed (Δy per frame)
 * modulates the transition speed of the page controller.
 */
export default function BackgroundScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  // particle engine init
  useEffect(() => {
    if (!canvasRef.current) return
    const handle = initParticles(canvasRef.current)
    useSceneStore.setHandle(handle)
    return () => {
      handle.dispose()
      useSceneStore.setHandle(null)
    }
  }, [])

  // build initial field, init controller, drive engine from controller
  useEffect(() => {
    let cancelled = false
    let unsub: (() => void) | undefined

    const wireUp = async () => {
      // pre-build every page's field so transitions are instant.
      await Promise.all([
        ensureField('home'),
        ensureField('work-01'),
        ensureField('work-02'),
        ensureField('about')
      ])
      if (cancelled) return

      pageController.init()
      applyPage(pageController.getState().currentId, 1)

      unsub = pageController.subscribe((s) => {
        let bind = 1
        let displayedId = s.currentId
        if (s.phase === 'release') {
          // bind ramps 1 → 0; field is still the OUTGOING page
          bind = 1 - s.phaseProgress
        } else if (s.phase === 'settling') {
          // field is now INCOMING (already committed when phase flipped),
          // bind ramps 0 → 1
          bind = s.phaseProgress
        }
        applyPage(displayedId, bind)
      })
    }
    void wireUp()

    return () => {
      cancelled = true
      unsub?.()
      pageController.dispose()
    }
  }, [])

  // pause when tab hidden
  useEffect(() => {
    const onVis = () => {
      useSceneStore.getState().handle?.setActive(!document.hidden)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // wheel events drive next/prev with speed-modulated transition
  useEffect(() => {
    let cooldownUntil = 0
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return                       // let pinch-zoom through
      e.preventDefault()
      const now = performance.now()
      if (now < cooldownUntil) return
      if (Math.abs(e.deltaY) < 12) return
      // fast scroll → faster transition
      const speed = Math.max(0.7, Math.min(2.6, Math.abs(e.deltaY) / 60))
      if (e.deltaY > 0) pageController.next({ speed })
      else pageController.prev({ speed })
      // lock out further switches for at least the release+settle baseline
      cooldownUntil = now + 600
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div ref={wrapRef} className={styles.wrap} aria-hidden="true">
      <div className={styles.backdrop} />
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  )
}
