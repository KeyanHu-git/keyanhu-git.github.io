import { useEffect, useRef } from 'react'
import { initParticles, type ParticleHandle } from '../lib/particles'
import { buildTargetField, type TargetField } from '../lib/textTargets'
import { pageController } from '../lib/pageController'
import { PAGES, type PageId, type PageDef } from '../lib/pages'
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

const FONT_MAIN   = (px: number) => `300 ${px}px/0.92 "Fraunces", Georgia, serif`
const FONT_ITALIC = (px: number) => `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`

function fontPxFor(text: string): number {
  const base = Math.min(window.innerWidth * 0.13, 200)
  if (text.length > 11) return base * 0.78
  if (text.length > 8)  return base * 0.92
  return base
}

async function buildPageField(def: PageDef): Promise<TargetField> {
  const fontPx = fontPxFor(def.title + (def.italicSuffix ?? ''))
  return buildTargetField({
    text: def.title,
    font: def.italic ? FONT_ITALIC(fontPx) : FONT_MAIN(fontPx),
    italicSuffix: def.italicSuffix
      ? { text: def.italicSuffix, font: FONT_ITALIC(fontPx) }
      : undefined,
    maxWidth: Math.min(window.innerWidth * 0.92, 1400),
    lineHeight: fontPx * 0.95,
    density: 0.6,
    maxPoints: 2400
  })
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

    const wireUp = async () => {
      const entries = await Promise.all(
        PAGES.map(async (p) => [p.id, await buildPageField(p)] as const)
      )
      if (cancelled) return
      for (const [id, field] of entries) fieldsRef.current.set(id, field)

      pageController.init()

      const apply = (id: PageId, bind: number) => {
        handle.setStage({
          field: fieldsRef.current.get(id) ?? null,
          cx: window.innerWidth / 2,
          cy: window.innerHeight * 0.42,
          bind
        })
      }
      apply(pageController.getState().currentId, 1)

      unsub = pageController.subscribe((s) => {
        let bind = 1
        if (s.phase === 'release')       bind = 1 - s.phaseProgress
        else if (s.phase === 'settling') bind = s.phaseProgress
        apply(s.currentId, bind)
      })
    }
    void wireUp()

    return () => {
      cancelled = true
      unsub?.()
      pageController.dispose()
      handle.dispose()
      handleRef.current = null
    }
  }, [])

  // 2. wheel → next/prev with speed-modulated transition
  useEffect(() => {
    let cooldownUntil = 0
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      e.preventDefault()
      const now = performance.now()
      if (now < cooldownUntil) return
      if (Math.abs(e.deltaY) < 12) return
      const speed = Math.abs(e.deltaY) / 60       // clamped inside controller
      if (e.deltaY > 0) pageController.next({ speed })
      else              pageController.prev({ speed })
      cooldownUntil = now + 600
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  // 3. tab hidden → suspend the engine RAF
  useEffect(() => {
    const onVis = () => handleRef.current?.setActive(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  return (
    <div className={styles.wrap} aria-hidden="true">
      <div className={styles.backdrop} />
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  )
}
