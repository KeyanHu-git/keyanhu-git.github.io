import type { TargetField } from '../textTargets'

/**
 * Two folded probability sheets separated by a curved region of negative
 * space. The About page is the hinge of the site's loop: crisp words exhale
 * into this unresolved distribution, which Home can condense from again.
 *
 * This is deliberately not a logo, figure, eye, orb, or generic circular
 * nebula. It closes on the same idea that drives the work: distributions
 * meeting at a boundary, with a few residual samples crossing it.
 */
export function buildLatentField(
  viewportWidth: number,
  viewportHeight: number
): TargetField {
  const width = Math.min(viewportWidth * 0.56, 780)
  const height = Math.min(viewportHeight * 0.62, 620)
  const n = 3000
  const points = new Float32Array(n * 2)
  const cx = width / 2
  const cy = height / 2

  for (let i = 0; i < n; i++) {
    const u =
      (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    const densityNoise =
      (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    const seam = Math.sin(u * Math.PI * 1.08) * 0.13 + u * 0.055
    const isResidual = Math.random() < 0.11

    let v: number
    if (isResidual) {
      // A few unresolved samples cross the divide.
      v = seam + densityNoise * 0.035
    } else {
      const side = (i & 1) === 0 ? -1 : 1
      const centrePressure = Math.pow(1 - Math.abs(u), 1.7)
      const gap = 0.055 + centrePressure * 0.085
      const sheetDepth = Math.abs(densityNoise) * 0.23
      v = seam + side * (gap + sheetDepth)
    }

    const fold = Math.sin((u + v) * Math.PI * 1.7) * 0.016
    points[i * 2] = cx + (u * 0.47 + v * 0.075) * width
    points[i * 2 + 1] = cy + (v + fold) * height
  }

  return { points, width, height, glyphPixels: n, kind: 'latent' }
}
