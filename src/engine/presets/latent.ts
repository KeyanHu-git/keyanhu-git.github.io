import type { TargetField } from '../textTargets'

/**
 * A wide atmospheric target for the closing scene.
 *
 * The particles do not resolve into an object. The existing transport engine
 * releases the previous word into several broad, overlapping current lines;
 * low binding and render-time tide offsets keep those currents moving after
 * arrival. The result is spatial motion behind the closing copy, not a symbol
 * that asks the viewer to decode it.
 */
export function buildLatentField(
  viewportWidth: number,
  viewportHeight: number
): TargetField {
  const width = viewportWidth * 1.04
  const height = viewportHeight * 0.98
  const n = 4800
  const points = new Float32Array(n * 2)
  const lanes = 6

  for (let i = 0; i < n; i++) {
    const lane = i % lanes
    const u = Math.random()
    const softNoise =
      (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    const baseV = (lane + 0.5) / lanes
    const longWave =
      Math.sin(u * Math.PI * 2.15 + lane * 1.37) * 0.047
    const counterWave =
      Math.sin(u * Math.PI * 5.1 - lane * 0.71) * 0.014
    const shear = (u - 0.5) * (lane % 2 === 0 ? 0.055 : -0.055)
    const v = baseV + longWave + counterWave + shear + softNoise * 0.14

    points[i * 2] = u * width
    points[i * 2 + 1] = Math.max(0, Math.min(height, v * height))
  }

  return { points, width, height, glyphPixels: n, kind: 'latent' }
}
