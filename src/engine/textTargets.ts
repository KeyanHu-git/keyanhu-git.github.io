/**
 * Given a piece of text + a region, produce a set of (x, y) target
 * positions sampled uniformly from the rendered glyph pixels.
 *
 * Used by the particle engine: each "converging" particle is assigned
 * one of these targets and pulled toward it, so the cloud of particles
 * resolves into a legible word.
 *
 * Implementation: render text to an offscreen canvas at low resolution,
 * walk its alpha channel, collect every pixel above threshold. This is
 * cheap and produces good coverage. Pretext owns the layout pass — its
 * `layoutWithLines` decides where each glyph sits before we rasterise.
 */

import {
  prepareWithSegments,
  layoutWithLines
} from '@chenglou/pretext'

export interface TargetField {
  // CSS-px coordinates (top-left origin), already laid out
  points: Float32Array          // [x0, y0, x1, y1, ...]
  /** Optional source-image colour for each point, packed RGB. Portrait
   *  fields use this to converge material as well as geometry. */
  colors?: Uint8ClampedArray
  /** Optional per-point colour reveal delay in [0, 1]. Lower values
   *  resolve earlier; the portrait uses this to establish the face
   *  before allowing the torso to finish. */
  revealDelay?: Float32Array
  width: number
  height: number
  glyphPixels: number           // how many of the points are inside a glyph
  /** Visual material hint. The engine uses this only for rendering
   *  character (point size / trail decay), never for page identity. */
  kind?: 'text' | 'portrait' | 'latent'
}

interface BuildOpts {
  text: string
  /** css shorthand like '300 220px/1 "Fraunces", serif' */
  font: string
  /** rendering width in CSS px (text wraps if needed) */
  maxWidth: number
  /** line-height in CSS px */
  lineHeight: number
  /** raster density — pixels per CSS px (lower → fewer targets) */
  density?: number
  /** max points returned (samples uniformly if exceeded) */
  maxPoints?: number
  /** italic suffix appended after main (Fraunces italic of e.g. " Hu") */
  italicSuffix?: { text: string; font: string }
}

/**
 * Wait once for fonts. Cheap — already-loaded fonts resolve immediately.
 */
async function fontsReady() {
  if ('fonts' in document) {
    try {
      await (document as Document & { fonts: { ready: Promise<unknown> } }).fonts.ready
    } catch { /* swallow */ }
  }
}

export async function buildTargetField(opts: BuildOpts): Promise<TargetField> {
  await fontsReady()

  const density = opts.density ?? 0.7
  const maxPoints = opts.maxPoints ?? 2400

  // Use pretext for the main text layout (gives us line widths + heights
  // computed without DOM reflow). For the headline we only have one line,
  // but using pretext here means we get the same metrics any future
  // multi-line target field will rely on.
  const prep = prepareWithSegments(opts.text, opts.font)
  const { lines } = layoutWithLines(prep, opts.maxWidth, opts.lineHeight)

  // canvas slightly taller than text — gives breathing room
  const cssW = opts.maxWidth
  const cssH = Math.max(opts.lineHeight, lines.length * opts.lineHeight)
  const rasterW = Math.max(1, Math.floor(cssW * density))
  const rasterH = Math.max(1, Math.floor(cssH * density))

  const canvas = document.createElement('canvas')
  canvas.width = rasterW
  canvas.height = rasterH
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, rasterW, rasterH)

  // emulate the layout we got from pretext
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.font = opts.font
  ctx.scale(density, density)

  // single-line case: centre horizontally
  // Re-measure with the canvas context (pretext doesn't expose glyph widths
  // for arbitrary text in v0.x — we trust both measurements line up because
  // both use the same browser font engine).
  const mainW = ctx.measureText(opts.text).width
  let italicW = 0
  if (opts.italicSuffix) {
    ctx.font = opts.italicSuffix.font
    italicW = ctx.measureText(opts.italicSuffix.text).width
    ctx.font = opts.font
  }
  const totalW = mainW + italicW
  let x = (cssW - totalW) / 2

  // y baseline — bottom of the cap-height region of the single line
  const metrics = ctx.measureText(opts.text)
  const ascent = metrics.actualBoundingBoxAscent || opts.lineHeight * 0.72
  const descent = metrics.actualBoundingBoxDescent || opts.lineHeight * 0.18
  const y = (cssH + ascent - descent) / 2

  ctx.fillText(opts.text, x, y)
  x += mainW

  if (opts.italicSuffix) {
    ctx.font = opts.italicSuffix.font
    ctx.fillText(opts.italicSuffix.text, x, y)
  }

  // sample the alpha
  const img = ctx.getImageData(0, 0, rasterW, rasterH).data
  const found: number[] = []
  for (let py = 0; py < rasterH; py++) {
    for (let px = 0; px < rasterW; px++) {
      const idx = (py * rasterW + px) * 4
      if (img[idx] > 110) {
        // record in CSS px space
        found.push(px / density, py / density)
      }
    }
  }

  // downsample to maxPoints uniformly
  const totalPairs = found.length / 2
  let points: Float32Array
  if (totalPairs <= maxPoints) {
    points = new Float32Array(found)
  } else {
    points = new Float32Array(maxPoints * 2)
    for (let i = 0; i < maxPoints; i++) {
      // uniform-ish stride sample with a small jitter
      const j = Math.floor(i * (totalPairs / maxPoints) + Math.random() * 0.5)
      points[i * 2] = found[j * 2]
      points[i * 2 + 1] = found[j * 2 + 1]
    }
  }

  return {
    points,
    width: cssW,
    height: cssH,
    glyphPixels: totalPairs,
    kind: 'text'
  }
}
