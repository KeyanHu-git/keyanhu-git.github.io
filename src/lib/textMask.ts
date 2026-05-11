/**
 * Render a single line of text to an offscreen canvas, return it as a
 * single-channel alpha mask suitable for upload as a WebGL texture.
 *
 * The mask is high-DPI and font-aware. The hero sampler shader reads
 * this mask to know "which pixels are text" — the sampling animation
 * then resolves noise → text only inside those pixels.
 */

export interface MaskOptions {
  text: string
  font: string                // CSS shorthand, e.g. '300 22vw/0.95 "Fraunces"'
  letterSpacing?: number      // px @ 1× DPR
  italicWord?: string         // optional second word rendered in italics
  italicFont?: string         // shorthand for the italic part
  italicLeadingGap?: number   // px gap between non-italic and italic part
  align?: 'left' | 'center' | 'right'
}

export interface MaskResult {
  canvas: HTMLCanvasElement
  width: number
  height: number
}

export async function renderTextMask(
  width: number,
  height: number,
  dpr: number,
  opts: MaskOptions
): Promise<MaskResult> {
  // wait for fonts to be available — Google Fonts is async
  if ('fonts' in document) {
    try {
      await (document as Document & { fonts: { ready: Promise<unknown> } }).fonts.ready
    } catch {
      /* fall through */
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(width * dpr))
  canvas.height = Math.max(1, Math.floor(height * dpr))

  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)

  // black bg, white text → alpha mask in red channel
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  // Measure to centre the composite text
  ctx.font = opts.font
  const mainMetrics = ctx.measureText(opts.text)
  let italicWidth = 0
  if (opts.italicWord && opts.italicFont) {
    ctx.font = opts.italicFont
    italicWidth = ctx.measureText(opts.italicWord).width + (opts.italicLeadingGap ?? 0)
    ctx.font = opts.font
  }

  // letter spacing kludge — manually advance pen
  const ls = opts.letterSpacing ?? 0
  const mainWidth =
    mainMetrics.width + ls * Math.max(0, opts.text.length - 1)
  const totalWidth = mainWidth + italicWidth

  let x: number
  if (opts.align === 'left') x = 0
  else if (opts.align === 'right') x = width - totalWidth
  else x = (width - totalWidth) / 2

  const ascent = mainMetrics.actualBoundingBoxAscent
  const descent = mainMetrics.actualBoundingBoxDescent
  const textHeight = ascent + descent
  const y = (height + textHeight) / 2 - descent

  // draw main text glyph-by-glyph to honour letter spacing
  for (let i = 0; i < opts.text.length; i++) {
    const ch = opts.text[i]
    ctx.fillText(ch, x, y)
    x += ctx.measureText(ch).width + ls
  }

  // draw italic part
  if (opts.italicWord && opts.italicFont) {
    x += opts.italicLeadingGap ?? 0
    ctx.font = opts.italicFont
    ctx.fillText(opts.italicWord, x, y)
  }

  return { canvas, width: canvas.width, height: canvas.height }
}
