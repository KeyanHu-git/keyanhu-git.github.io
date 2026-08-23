import { buildTargetField, type TargetField } from '../textTargets'

export interface TitleTextSpec {
  text: string
  italic: boolean
  italicSuffix?: string
}

const FONT_MAIN   = (px: number) => `300 ${px}px/0.92 "Fraunces", Georgia, serif`
const FONT_ITALIC = (px: number) => `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`
// Work-title weight (matches PageStage .workTitle: Fraunces 400).
const FONT_WORK   = (px: number) => `400 ${px}px "Fraunces", Georgia, serif`

let measureCtx: CanvasRenderingContext2D | null = null
function measureTextWidth(text: string, font: string): number | null {
  if (typeof document === 'undefined') return null
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) return null
  measureCtx.font = font
  return measureCtx.measureText(text).width
}

/**
 * Title font size. Start from the ideal hero size (viewport-relative,
 * capped at 200px) and shrink only as much as needed so the rendered
 * string fits the field width. Short titles ("Keyan Hu", "About") keep
 * the full size; long ones ("Multimodal Generation") scale down to fit
 * instead of clipping at the canvas edges. Pure sizing — no engine or
 * motion behaviour changes here.
 */
export function titleFontPxFor(
  text: string,
  viewportWidth: number,
  italic = false,
  viewportHeight?: number,
): number {
  const compactHeightCap = viewportHeight !== undefined && Math.min(viewportWidth, viewportHeight) < 600
    ? viewportHeight * 0.17
    : Number.POSITIVE_INFINITY
  const base = Math.min(viewportWidth * 0.13, compactHeightCap, 200)
  const isResearchDirection = text === 'Multimodal Generation' || text === 'Earth Observation'
  const portraitPhone = viewportWidth <= 767
    && viewportHeight !== undefined
    && viewportWidth <= viewportHeight
  // Research-direction titles need more lateral silence than the identity
  // title. Keep the already-approved portrait treatment intact, while the
  // desktop field breathes inside an 80vw / 1120px optical frame.
  const maxTextWidth = isResearchDirection && !portraitPhone
    ? Math.min(viewportWidth * 0.80, 1120)
    : Math.min(viewportWidth * 0.88, 1240)
  const width = measureTextWidth(text, italic ? FONT_ITALIC(base) : FONT_MAIN(base))
  if (width == null) {
    // SSR / no-canvas fallback: coarse length-based heuristic
    if (text.length > 11) return base * 0.78
    if (text.length > 8)  return base * 0.92
    return base
  }
  // Never scale up past the ideal size; only down to fit the width.
  return width <= maxTextWidth ? base : base * (maxTextWidth / width)
}

/**
 * Rendered pixel width of the big centre word at its autofit size — the
 * reference the work-title layout sizes itself against (≈0.8 × this).
 */
export function bigWordWidthPx(
  text: string,
  viewportWidth: number,
  italic = false,
  viewportHeight?: number,
): number {
  const fontPx = titleFontPxFor(text, viewportWidth, italic, viewportHeight)
  const w = measureTextWidth(text, italic ? FONT_ITALIC(fontPx) : FONT_MAIN(fontPx))
  return w ?? viewportWidth * 0.5
}

/** Rendered pixel width of a work title (Fraunces 400) at a given size. */
export function workTitleWidthPx(text: string, fontPx: number): number {
  const w = measureTextWidth(text, FONT_WORK(fontPx))
  return w ?? text.length * fontPx * 0.52
}

export async function buildTitleTextField(
  spec: TitleTextSpec,
  viewportWidth: number,
  viewportHeight?: number,
  fontScale = 1,
): Promise<TargetField> {
  const fullText = spec.text + (spec.italicSuffix ?? '')
  const safeFontScale = Number.isFinite(fontScale)
    ? Math.max(0.65, Math.min(1.15, fontScale))
    : 1
  const fontPx = titleFontPxFor(fullText, viewportWidth, spec.italic, viewportHeight) * safeFontScale
  const compact = viewportHeight !== undefined && Math.min(viewportWidth, viewportHeight) < 600
  return buildTargetField({
    text: spec.text,
    font: spec.italic ? FONT_ITALIC(fontPx) : FONT_MAIN(fontPx),
    italicSuffix: spec.italicSuffix
      ? { text: spec.italicSuffix, font: FONT_ITALIC(fontPx) }
      : undefined,
    maxWidth: Math.min(viewportWidth * 0.92, 1400),
    lineHeight: fontPx * 0.95,
    // Small type needs a finer target lattice, not a scaled-down copy of
    // the desktop raster. Even assignment then spends each particle on a
    // different part of the glyph instead of creating additive white clumps.
    density: compact ? 1.15 : 0.6,
    maxPoints: compact ? 3600 : 2400,
    assignment: compact ? 'stratified' : 'random',
  })
}
