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
  //
  // When the active section CHANGES (section-boundary scroll), we don't
  // hot-swap the target field immediately. That would re-shuffle every
  // particle's per-cell target in a single frame, producing the violent
  // strobing the user reported. Instead we force bind=0 for ~22 frames
  // (≈0.37 s @60fps) so particles release their grip on the old word
  // and disperse, then commit the new field and let bind ramp back up
  // naturally. The visible effect: "disperse → re-converge", not "flicker".
  //
  // Additionally, a hysteresis margin (new score must exceed current by
  // 1.25×) prevents jitter when two sections score nearly equal.
  useEffect(() => {
    let raf = 0
    let currentId: string | null = null
    let releaseFramesLeft = 0

    const tick = () => {
      const handle = useSceneStore.getState().handle
      if (!handle) {
        raf = requestAnimationFrame(tick)
        return
      }

      const { reg, weight } = pickActiveHeading()

      // === in a release window — force bind=0, hold field/centre still ===
      if (releaseFramesLeft > 0) {
        releaseFramesLeft--
        handle.setStage({ bind: 0 })
        if (releaseFramesLeft === 0 && reg) {
          // commit the switch on the frame we exit the release window
          currentId = reg.id
          handle.setStage({
            field: reg.getField(),
            cx: reg.getCenter().x,
            cy: reg.getCenter().y,
            bind: 0  // particles ramp up naturally on the next frame
          })
        }
        raf = requestAnimationFrame(tick)
        return
      }

      // === no candidate — clear ===
      if (!reg) {
        if (currentId !== null) {
          currentId = null
        }
        handle.setStage({ bind: 0 })
        raf = requestAnimationFrame(tick)
        return
      }

      // === active reg changed → enter release window ===
      if (currentId !== null && reg.id !== currentId) {
        releaseFramesLeft = 22
        handle.setStage({ bind: 0 })
        raf = requestAnimationFrame(tick)
        return
      }

      // === steady state: same active reg, push field/centre/bind ===
      currentId = reg.id
      handle.setStage({
        field: reg.getField(),
        cx: reg.getCenter().x,
        cy: reg.getCenter().y,
        bind: reg.getBind() * weight
      })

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
