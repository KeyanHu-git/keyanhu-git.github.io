import { useEffect, useRef } from 'react'
import { initParticles, type ParticleHandle } from '../engine/particles'
import type { TargetField } from '../engine/textTargets'
import { buildTitleTextField } from '../engine/presets/text'
import { buildEyeHandoffField } from '../engine/presets/eyeHandoff'
import { pageController, type PageState } from '../flow/pageController'
import { resolveParticleStage } from '../flow/particleStageResolver'
import { PAGES, type PageId, type PageDef } from '../content/pages'
import styles from './BackgroundScene.module.css'
import {
  DEFAULT_DISSOLVE_DESIGN,
  DEFAULT_EYE_ENTRY_DESIGN,
  type DissolveDesign,
  type EyeEntryDesign,
} from '../flow/dissolveDesign'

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

async function buildPageField(
  def: PageDef,
  viewportWidth: number,
  viewportHeight: number,
  researchTitleScale = 1,
): Promise<TargetField> {
  // The closing scene has its own particle renderer. The main title pool
  // still needs destinations for particle-level continuity, but those
  // destinations are an invisible handoff reservoir rather than a second
  // final-page composition.
  if (def.id === 'about') {
    return buildEyeHandoffField(viewportWidth, viewportHeight)
  }
  const fontScale = def.id === 'multimodal' || def.id === 'earth-observation'
    ? researchTitleScale
    : 1
  return buildTitleTextField({
    text: def.title,
    italic: def.italic,
    italicSuffix: def.italicSuffix,
  }, viewportWidth, viewportHeight, fontScale)
}

async function buildAllPageFields(
  viewportWidth: number,
  viewportHeight: number,
  researchTitleScale = 1,
): Promise<Map<PageId, TargetField>> {
  const entries = await Promise.all(
    PAGES.map(async (p) => [
      p.id,
      await buildPageField(p, viewportWidth, viewportHeight, researchTitleScale),
    ] as const)
  )
  return new Map(entries)
}

const ENTRY_LAYER_MS = 2600
const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

export default function BackgroundScene({
  entered = false,
  researchAnchorYRatio,
  researchTitleScale = 1,
  historyResetToken,
  dissolveDesign = DEFAULT_DISSOLVE_DESIGN,
  eyeEntryDesign = DEFAULT_EYE_ENTRY_DESIGN,
}: {
  entered?: boolean
  /** Optically lifts the two research-direction title fields. */
  researchAnchorYRatio?: number
  /** Scales research title targets without touching ambient particles. */
  researchTitleScale?: number
  /** DEV studio hook: clear feedback trails when a timeline moves backward. */
  historyResetToken?: number
  /** Authored 04 -> 01 material language; the studio may override it. */
  dissolveDesign?: DissolveDesign
  /** Authored 03 -> 04 title release; the studio may override it. */
  eyeEntryDesign?: EyeEntryDesign
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const handleRef = useRef<ParticleHandle | null>(null)
  const fieldsRef = useRef<Map<PageId, TargetField>>(new Map())
  const entryProgressRef = useRef(entered ? 1 : 0)
  const refreshStageRef = useRef<(() => void) | null>(null)
  const dissolveDesignRef = useRef(dissolveDesign)
  const eyeEntryDesignRef = useRef(eyeEntryDesign)
  const entryRafRef = useRef(0)
  const researchAnchorYRatioRef = useRef(researchAnchorYRatio)
  const researchTitleScaleRef = useRef(
    Math.max(0.65, Math.min(1.15, researchTitleScale)),
  )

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
      handle.setStage(resolveParticleStage({
        pageState: s,
        fields: fieldsRef.current,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        entryProgress: entryProgressRef.current,
        researchAnchorYRatio: researchAnchorYRatioRef.current,
        dissolveDesign: dissolveDesignRef.current,
        eyeEntryDesign: eyeEntryDesignRef.current,
      }))
    }

    const refreshStage = () => apply(pageController.getState())
    refreshStageRef.current = refreshStage

    const rebuildFieldsForViewport = async (viewportWidth: number) => {
      const seq = ++rebuildSeq
      const nextFields = await buildAllPageFields(
        viewportWidth,
        window.innerHeight,
        researchTitleScaleRef.current,
      )
      if (cancelled || seq !== rebuildSeq) return
      // The interim field was proportionally scaled while the viewport was
      // moving. Drop its short-lived feedback silhouette before committing
      // the freshly rasterised glyph, otherwise both widths remain visible.
      handle.resetHistory()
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
      const initialFields = await buildAllPageFields(
        initialWidth,
        window.innerHeight,
        researchTitleScaleRef.current,
      )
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
      refreshStageRef.current = null
      if (resizeTimer) window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', scheduleResizeRefresh)
      unsub?.()
      pageController.dispose()
      handle.dispose()
      handleRef.current = null
    }
  }, [])

  useEffect(() => {
    if (entryRafRef.current) {
      cancelAnimationFrame(entryRafRef.current)
      entryRafRef.current = 0
    }

    const from = entryProgressRef.current
    const to = entered ? 1 : 0
    if (Math.abs(from - to) < 0.001) {
      entryProgressRef.current = to
      refreshStageRef.current?.()
      return
    }

    const start = performance.now()
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / ENTRY_LAYER_MS)
      const eased = easeInOutCubic(t)
      entryProgressRef.current = from + (to - from) * eased
      refreshStageRef.current?.()
      if (t < 1) {
        entryRafRef.current = requestAnimationFrame(tick)
      } else {
        entryRafRef.current = 0
      }
    }
    entryRafRef.current = requestAnimationFrame(tick)
    return () => {
      if (entryRafRef.current) {
        cancelAnimationFrame(entryRafRef.current)
        entryRafRef.current = 0
      }
    }
  }, [entered])

  useEffect(() => {
    researchAnchorYRatioRef.current = researchAnchorYRatio
    refreshStageRef.current?.()
  }, [researchAnchorYRatio])

  useEffect(() => {
    dissolveDesignRef.current = dissolveDesign
    refreshStageRef.current?.()
  }, [dissolveDesign])

  useEffect(() => {
    eyeEntryDesignRef.current = eyeEntryDesign
    refreshStageRef.current?.()
  }, [eyeEntryDesign])

  useEffect(() => {
    if (historyResetToken === undefined) return
    handleRef.current?.resetHistory()
  }, [historyResetToken])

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
      <canvas ref={canvasRef} className={styles.canvas} data-particle-field="main" />
    </div>
  )
}
