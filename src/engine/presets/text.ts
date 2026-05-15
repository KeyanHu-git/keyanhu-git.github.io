import { buildTargetField, type TargetField } from '../textTargets'

export interface TitleTextSpec {
  text: string
  italic: boolean
  italicSuffix?: string
}

const FONT_MAIN   = (px: number) => `300 ${px}px/0.92 "Fraunces", Georgia, serif`
const FONT_ITALIC = (px: number) => `italic 300 ${px}px/0.92 "Fraunces", Georgia, serif`

export function titleFontPxFor(text: string, viewportWidth: number): number {
  const base = Math.min(viewportWidth * 0.13, 200)
  if (text.length > 11) return base * 0.78
  if (text.length > 8)  return base * 0.92
  return base
}

export async function buildTitleTextField(
  spec: TitleTextSpec,
  viewportWidth: number
): Promise<TargetField> {
  const fontPx = titleFontPxFor(spec.text + (spec.italicSuffix ?? ''), viewportWidth)
  return buildTargetField({
    text: spec.text,
    font: spec.italic ? FONT_ITALIC(fontPx) : FONT_MAIN(fontPx),
    italicSuffix: spec.italicSuffix
      ? { text: spec.italicSuffix, font: FONT_ITALIC(fontPx) }
      : undefined,
    maxWidth: Math.min(viewportWidth * 0.92, 1400),
    lineHeight: fontPx * 0.95,
    density: 0.6,
    maxPoints: 2400,
  })
}
