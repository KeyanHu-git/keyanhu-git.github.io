import type { TargetField } from '../textTargets'

/** Small deterministic generator: rebuilding after resize must not reshuffle
 *  the handoff paths while the page is visible. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Invisible transport reservoir shared by the title field and the closing eye.
 *
 * These coordinates never become a fifth visual composition. While entering
 * the final state, title particles travel through the eye's corneal footprint
 * and lose light individually; once they arrive the title pool is fully
 * transparent. The reverse route releases the same particles when the loop
 * begins again.
 */
export function buildEyeHandoffField(
  viewportWidth: number,
  viewportHeight: number
): TargetField {
  const mobile = viewportWidth < 760
  const width = Math.min(
    viewportWidth * (mobile ? 0.84 : 0.58),
    viewportHeight * 1.16
  )
  const height = width * 0.54
  const count = 3200
  const points = new Float32Array(count * 2)
  const random = seeded(40724)

  for (let i = 0; i < count; i++) {
    const family = random()
    let nx = 0
    let ny = 0

    if (family < 0.58) {
      // Corneal footprint: broad enough to receive the old title without
      // collapsing it into a conspicuous point or circular loading motif.
      nx = random() * 2 - 1
      const aperture = Math.pow(Math.max(0, 1 - nx * nx), 0.62)
      ny = (random() * 2 - 1) * aperture * 0.72
      ny += nx * 0.045
    } else if (family < 0.84) {
      // Iris catch: several soft radii prevent a bright, rigid ring at the
      // final frames of the handoff.
      const angle = random() * Math.PI * 2
      const radius = 0.34 + random() * 0.24
      nx = Math.cos(angle) * radius
      ny = Math.sin(angle) * radius * 1.08
    } else {
      // Eyelid/canthus lanes give incoming paths the same asymmetry as the
      // living eye, without drawing a second visible eyelid.
      nx = random() * 2 - 1
      const aperture = Math.pow(Math.max(0, 1 - nx * nx), 0.68)
      const upper = (i & 1) === 0
      ny = (upper ? -1 : 1) * aperture * (0.76 + random() * 0.12)
      ny += nx * 0.055 + (random() - 0.5) * 0.055
    }

    points[i * 2] = width * (0.5 + nx * 0.47)
    points[i * 2 + 1] = height * (0.5 + ny * 0.46)
  }

  return {
    points,
    width,
    height,
    glyphPixels: count,
    kind: 'handoff'
  }
}
