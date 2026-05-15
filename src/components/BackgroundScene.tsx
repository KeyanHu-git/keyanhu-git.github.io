import { useEffect, useRef } from 'react'
import { initParticles, type ParticleHandle } from '../engine/particles'
import type { TargetField } from '../engine/textTargets'
import { buildTitleTextField } from '../engine/presets/text'
import { pageController, type PageState } from '../flow/pageController'
import { PAGES, type PageId, type PageDef } from '../content/pages'
import styles from './BackgroundScene.module.css'

/**
 * Owner of the particle engine.
 *
 *   • Boots the WebGL engine once and keeps the handle in a ref — no
 *     global store, no service locator. The page controller delivers
 *     state via subscribe(); we translate that into setStage() calls.
 *   • Pre-builds every page's TargetField on mount (cached in a Map
 *     ref). Page transitions then commit instantly.
 *   • Wires the side-channel inputs that drive the page controller —
 *     wheel (with speed multiplier) and tab visibility (pauses RAF).
 */

async function buildPageField(def: PageDef, viewportWidth: number): Promise<TargetField> {
  return buildTitleTextField({
    text: def.title,
    italic: def.italic,
    italicSuffix: def.italicSuffix,
  }, viewportWidth)
}

async function buildAllPageFields(viewportWidth: number): Promise<Map<PageId, TargetField>> {
  const entries = await Promise.all(
    PAGES.map(async (p) => [p.id, await buildPageField(p, viewportWidth)] as const)
  )
  return new Map(entries)
}

export default function BackgroundScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const handleRef = useRef<ParticleHandle | null>(null)
  const fieldsRef = useRef<Map<PageId, TargetField>>(new Map())

  // 1. boot the engine + preload every page's field, then wire to controller
  useEffect(() => {
    if (!canvasRef.current) return
    const handle = initParticles(canvasRef.current)
    handleRef.current = handle

    let cancelled = false
    let unsub: (() => void) | undefined
    let resizeTimer = 0
    let rebuildSeq = 0
    let fieldWidth = window.innerWidth

    const apply = (s: PageState) => {
      const currentField = fieldsRef.current.get(s.currentId) ?? null
      const nextField = s.toId ? (fieldsRef.current.get(s.toId) ?? null) : null
      handle.setStage({
        currentField,
        nextField,
        transition: s.phase === 'transitioning' ? s.progress : 0,
        cx: window.innerWidth / 2,
        cy: window.innerHeight * 0.42,
        bind: 1
      })
    }

    const refreshStage = () => apply(pageController.getState())

    const rebuildFieldsForViewport = async (viewportWidth: number) => {
      const seq = ++rebuildSeq
      const nextFields = await buildAllPageFields(viewportWidth)
      if (cancelled || seq !== rebuildSeq) return
      fieldsRef.current = nextFields
      fieldWidth = viewportWidth
      refreshStage()
    }

    const scheduleResizeRefresh = () => {
      refreshStage()
      if (resizeTimer) window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        resizeTimer = 0
        const nextWidth = window.innerWidth
        if (Math.abs(nextWidth - fieldWidth) < 2) {
          refreshStage()
          return
        }
        void rebuildFieldsForViewport(nextWidth)
      }, 140)
    }

    const wireUp = async () => {
      const initialWidth = window.innerWidth
      const initialFields = await buildAllPageFields(initialWidth)
      if (cancelled) return
      fieldsRef.current = initialFields
      fieldWidth = initialWidth

      pageController.init()

      apply(pageController.getState())
      unsub = pageController.subscribe(apply)
      window.addEventListener('resize', scheduleResizeRefresh)
      if (Math.abs(window.innerWidth - fieldWidth) >= 2) {
        void rebuildFieldsForViewport(window.innerWidth)
      }
    }
    void wireUp()

    return () => {
      cancelled = true
      if (resizeTimer) window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', scheduleResizeRefresh)
      unsub?.()
      pageController.dispose()
      handle.dispose()
      handleRef.current = null
    }
  }, [])

  // 2. tab hidden → suspend the engine RAF
  useEffect(() => {
    const onVis = () => handleRef.current?.setActive(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const debug = typeof window !== 'undefined' && (
    !!(window as unknown as { __BUTTERFLY_DEBUG?: unknown }).__BUTTERFLY_DEBUG ||
    new URLSearchParams(window.location.search).get('debug') === 'butterfly'
  )

  return (
    <div className={styles.wrap} aria-hidden="true">
      {!debug && <div className={styles.backdrop} />}
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  )
}
