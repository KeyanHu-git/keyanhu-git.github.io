/**
 * Tiny façade around buildTargetField + particle engine that the page
 * controller talks to. Caches one TargetField per pageId so we don't
 * re-rasterise text every transition.
 */

import { buildTargetField, type TargetField } from './textTargets'
import { PAGES, type PageId } from './pages'
import { useSceneStore } from './sceneStore'

const cache = new Map<PageId, TargetField>()

const FONT_MAIN = (px: number) =>
  `300 ${px}px/0.92 "Fraunces", Georgia, serif`
const FONT_ITALIC = (px: number) =>
  `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`

function fontPxFor(text: string): number {
  // longer words need to shrink so they don't run off the viewport.
  // Particle field width is ~85% of viewport.
  const base = Math.min(window.innerWidth * 0.13, 200)
  if (text.length > 11) return base * 0.78
  if (text.length > 8)  return base * 0.92
  return base
}

export async function ensureField(id: PageId): Promise<TargetField | null> {
  const def = PAGES.find((p) => p.id === id)
  if (!def) return null

  if (cache.has(id)) return cache.get(id)!

  const fontPx = fontPxFor(def.title + (def.italicSuffix ?? ''))
  const maxWidth = Math.min(window.innerWidth * 0.92, 1400)
  const lineHeight = fontPx * 0.95

  const field = await buildTargetField({
    text: def.title,
    font: def.italic ? FONT_ITALIC(fontPx) : FONT_MAIN(fontPx),
    italicSuffix: def.italicSuffix
      ? { text: def.italicSuffix, font: FONT_ITALIC(fontPx) }
      : undefined,
    maxWidth,
    lineHeight,
    density: 0.6,
    maxPoints: 2400
  })
  cache.set(id, field)
  return field
}

/** Apply a page's field + centre + bind onto the particle stage. */
export function applyPage(id: PageId, bind: number) {
  const field = cache.get(id)
  const handle = useSceneStore.getState().handle
  if (!handle) return
  handle.setStage({
    field: field ?? null,
    cx: window.innerWidth / 2,
    cy: window.innerHeight * 0.42,
    bind
  })
}

export function invalidateCache() { cache.clear() }
