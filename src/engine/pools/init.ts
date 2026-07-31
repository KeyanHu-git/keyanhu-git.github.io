// Moved from particles.ts (particle allocation loop: pool assignment + bKind/bWing/bSide/hueSeed)
//
// What's here: deterministic-shape (random-state) particle array allocation, including sub-pool ranges
// for butterfly (SPINE / ANTENNA / WING).
// What's NOT here: title-field assignment (./titleField.ts), palette (./palette.ts).

import type { Particle, SourceKind } from '../core/types'
import { COUNT, TITLE_FRAC, BUTTERFLY_FRAC } from '../core/constants'
import { JUNCTION_N } from '../butterfly/constants'

// Noise gets the remainder.
export const TITLE_N     = Math.floor(COUNT * TITLE_FRAC)
export const BUTTERFLY_N = Math.floor(COUNT * BUTTERFLY_FRAC)

// Butterfly sub-pools, allocated in contiguous index ranges:
//   [0,                          SPINE_N)                     — body spine
//   [SPINE_N,                    SPINE_N+ANT_N)               — antennae
//   [SPINE_N+ANT_N,              SPINE_N+ANT_N+JUNCTION_N)    — junction halo
//   [SPINE_N+ANT_N+JUNCTION_N,   BUTTERFLY_N)                 — wings
// Body is intentionally tiny; antennae are a small structural cue;
// junction halo is a soft thorax fuzz bridging body and wing.
export const SPINE_N = 90
export const ANT_N   = 40
export { JUNCTION_N }

export function allocateParticles(W: number, H: number): Particle[] {
  const particles: Particle[] = []
  for (let i = 0; i < COUNT; i++) {
    let src: SourceKind
    if (i < TITLE_N) src = 'title'
    else if (i < TITLE_N + BUTTERFLY_N) src = 'butterfly'
    else src = 'noise'

    // Within the butterfly pool, assign bKind by sub-range.
    const bIdx = i - TITLE_N
    let bKind: 0 | 1 | 2 | 3 = 0
    if (src === 'butterfly') {
      if (bIdx < SPINE_N) bKind = 1
      else if (bIdx < SPINE_N + ANT_N) bKind = 2
      else if (bIdx < SPINE_N + ANT_N + JUNCTION_N) bKind = 3
    }

    // Wing side alternates to keep population balanced (only matters for wings).
    // For junction particles, bSide picks FW (+1) vs HW (−1) gaussian
    // cluster — see butterfly/junction.ts field-reuse table.
    const bSide: -1 | 1 = (i & 1) === 0 ? -1 : 1

    // Wing kind: within the wing sub-pool, first 60% are forewings,
    // remainder are hindwings. Forewing carries more surface in real
    // butterflies, so it gets the larger particle share.
    let bWing: 0 | 1 = 0
    if (src === 'butterfly' && bKind === 0) {
      const wingIdx = bIdx - (SPINE_N + ANT_N + JUNCTION_N)
      const wingTotal = BUTTERFLY_N - SPINE_N - ANT_N - JUNCTION_N
      bWing = (wingIdx < wingTotal * 0.60) ? 0 : 1
    }

    // Size band per source. Title stays finer than the ambient
    // substrate; thickness is introduced later as a material transition.
    const baseSize = src === 'butterfly'
      ? 1.10 + Math.random() * 0.70
      : src === 'title'
        ? 0.42 + Math.random() * 0.88
        : 0.55 + Math.random() * 1.05

    // Lock wing particles to rust/orange palette indices (0-2) for Monarch read.
    // Spine, antennae, and other pools keep full-spectrum random hue.
    const isWingParticle = src === 'butterfly' && bKind === 0
    const hueSeed = isWingParticle ? Math.random() * 0.42 : Math.random()
    const introX = Math.random() * W
    const introY = Math.random() * H
    const introDepth = Math.random() * 1.6 - 0.8
    const depth = src === 'noise' ? introDepth : 0
    const introVelocity = src === 'butterfly' ? 1.25 : 1.05

    particles.push({
      x: introX,
      y: introY,
      vx: (Math.random() - 0.5) * introVelocity,
      vy: (Math.random() - 0.5) * introVelocity,
      depth,
      hx: Math.random() * W,
      hy: Math.random() * H,
      src,
      introX,
      introY,
      introDepth,
      introDelay: Math.random() * 0.42,
      ltxFrom: 0, ltyFrom: 0,
      ltxTo: 0,   ltyTo: 0,
      targetRFrom: -1, targetGFrom: 0, targetBFrom: 0,
      targetRTo: -1, targetGTo: 0, targetBTo: 0,
      revealFrom: 1,
      revealTo: 1,
      observerInk: 0,
      hueSeed,
      size: baseSize,
      startDelay: Math.pow(Math.random(), 1.35) * 0.24,
      bKind,
      bSide,
      bU: Math.random(),
      bV: Math.random() * 2 - 1,          // [-1, +1]
      bWing
    })
  }
  return particles
}
