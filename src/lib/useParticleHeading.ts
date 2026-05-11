import { useEffect } from 'react'
import { buildTargetField, type TargetField } from './textTargets'
import { headings } from './particleHeadings'

interface Opts {
  id: string
  text: string
  italicSuffix?: { text: string; font: (px: number) => string }
  font: (px: number) => string
  /** clamp(min(viewport * vw, max)) — caller controls */
  getFontPx: () => number
  /** caller controls bind (Hero needs cycle; others = 1 while visible) */
  bind?: () => number
  /** the element whose bounding rect drives visibility scoring */
  elRef: React.RefObject<HTMLElement | null>
  /** an optional element that anchors the particle centre (defaults to elRef) */
  anchorRef?: React.RefObject<HTMLElement | null>
}

/**
 * Section hook: builds a TargetField for the heading text, registers
 * with the global headings store so the BackgroundScene resolver can
 * pick the active section.
 */
export function useParticleHeading(opts: Opts) {
  useEffect(() => {
    let alive = true
    let field: TargetField | null = null

    const build = async () => {
      const fontPx = opts.getFontPx()
      try {
        field = await buildTargetField({
          text: opts.text,
          font: opts.font(fontPx),
          italicSuffix: opts.italicSuffix
            ? { text: opts.italicSuffix.text, font: opts.italicSuffix.font(fontPx) }
            : undefined,
          maxWidth: Math.min(window.innerWidth * 0.9, 1300),
          lineHeight: fontPx * 0.95,
          density: 0.55,
          maxPoints: 1800
        })
      } catch (e) {
        console.error('[heading] field build failed', opts.id, e)
      }
    }
    void build()

    headings.register({
      id: opts.id,
      getRect: () => opts.elRef.current?.getBoundingClientRect() ?? null,
      getCenter: () => {
        const el = opts.anchorRef?.current ?? opts.elRef.current
        if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      },
      getBind: opts.bind ?? (() => 1),
      getField: () => field
    })

    const onResize = () => { void build() }
    window.addEventListener('resize', onResize, { passive: true })

    return () => {
      alive = false
      headings.unregister(opts.id)
      window.removeEventListener('resize', onResize)
      void alive
    }
  }, [opts.id])
}
