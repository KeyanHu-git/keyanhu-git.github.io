import type { TargetField } from '../textTargets'

/**
 * A non-text "latent" target field — a soft nebula of points the particles
 * relax into instead of a word.
 *
 * Used by the About page, which is the hinge of the site's loop rather than
 * an endpoint: the crisp words exhale back toward noise here (data → noise,
 * the forward-diffusion half), and that same scattered distribution is the
 * seed Home re-condenses into "Keyan Hu" when the cycle comes round again.
 * Plugged into the normal flow-matching pipeline as just another point set —
 * the dissolve / re-form reads for free; only `bind` is lowered (see the
 * stage resolver) so the cloud keeps drifting instead of locking to a shape.
 *
 * Points follow a sum-of-uniforms bell: denser at the centre, soft at the
 * edges, so it reads as a nebula, not a uniform fill.
 */
export function buildLatentField(viewportWidth: number, viewportHeight: number): TargetField {
  const width = Math.min(viewportWidth * 0.72, 980)
  const height = Math.min(viewportHeight * 0.44, 460)
  const n = 2200
  const points = new Float32Array(n * 2)
  const cx = width / 2
  const cy = height / 2
  for (let i = 0; i < n; i++) {
    const gx = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    const gy = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    points[i * 2]     = cx + gx * width * 0.5
    points[i * 2 + 1] = cy + gy * height * 0.5
  }
  return { points, width, height, glyphPixels: n, kind: 'latent' }
}
