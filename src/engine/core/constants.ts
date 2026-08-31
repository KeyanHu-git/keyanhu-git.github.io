// Moved from particles.ts L22-L23, L352-L367 (COUNT, STRIDE, pool fractions, sub-pool sizes)
//
// What's here: global engine sizing knobs (particle count, vertex stride, pool ratios).
// What's NOT here: butterfly geometry constants (see ../butterfly/constants.ts),
//                  motion / flap constants (see ../motion/flap.ts).
// Add new GLOBAL scalars here. Add pool-local scalars in the pool's own module.

export const COUNT = 10400
export const STRIDE = 8   // x, y, size, r, g, b, a, stable light seed — interleaved

/**
 * Scale particle sprites continuously with the viewport's physical reading
 * surface. Geometry already responds to the viewport; without a matching
 * sprite curve, phone layouts keep desktop-sized grains and become coarse.
 * A non-zero floor preserves sub-pixel coverage and the site's airy texture.
 */
export function particleVisualScaleForViewport(width: number, height: number): number {
  const shortEdge = Math.max(1, Math.min(width, height))
  if (shortEdge >= 720) return 1
  const progress = Math.max(0, Math.min(1, (shortEdge - 320) / 400))
  // Optical rather than geometric scaling: a phone still needs enough point
  // area for antialiasing and bloom to join neighbouring grains into light.
  return 0.78 + Math.pow(progress, 0.62) * 0.22
}

/**
 * Text is an information-bearing particle field, so it needs a finer optical
 * profile than atmospheric material. This curve stays continuous through
 * tablet sizes and converges back to the shared desktop scale at 720 px.
 */
export function titleParticleScaleForViewport(width: number, height: number): number {
  const shortEdge = Math.max(1, Math.min(width, height))
  const progress = Math.max(0, Math.min(1, (shortEdge - 320) / 400))
  const portraitPhone = width <= 767 && width <= height
  const portraitRefinement = portraitPhone ? 0.90 : 1
  return particleVisualScaleForViewport(width, height)
    * (0.60 + progress * 0.40)
    * portraitRefinement
}

/**
 * Keep the desktop material at full density, but scale the simulation
 * budget with the amount of screen a compact device can actually show.
 * The square-root curve preserves visual density without asking a phone
 * to simulate and upload thousands of particles that collapse onto the
 * same few physical pixels.
 */
export function particleCountForViewport(width: number, height: number): number {
  const compact = Math.min(width, height) < 600
  if (!compact) return COUNT

  const referenceArea = 1280 * 720
  const areaScale = Math.sqrt(Math.max(1, width * height) / referenceArea)
  const densityScale = Math.max(0.54, Math.min(0.68, areaScale))
  return Math.round((COUNT * densityScale) / 100) * 100
}

// ===== Pool ratios =====
//
// Per spec: foreground (title) / animation (butterfly) / noise.
// Butterfly is intentionally *low* density — covers the full page as a
// soft scattered cloud, not a packed shape. Noise pool drifts under
// everything for ambient life. (SmallText pool — TOC + subtitle/meta/
// links — will carve out of the foreground share in a later pass.)
export const TITLE_FRAC     = 0.55
export const BUTTERFLY_FRAC = 0.30
