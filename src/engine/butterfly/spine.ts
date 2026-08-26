// Moved from particles.ts (bKind===1 branch of butterflyTarget)
//
// What's here: thorax+abdomen spine geometry — gaussian thorax bulge + tapered abdomen + breathing wave.
// What's NOT here: pose application — passed in via context; this only writes body-local lx/ly/lz.

import type { Particle } from '../core/types'
import { SPINE_HALF, SPINE_RAD, SPINE_WIGGLE } from './constants'

export function evaluateSpine(
  p: Particle, t: number, out: { x: number; y: number; z: number }
) {
  const wave = Math.sin(t * 1.3 + p.bMotionPhase) * SPINE_WIGGLE
  out.x = p.bLocalX + wave * 0.6
  out.y = p.bLocalY + wave * 0.4
  out.z = p.bLocalZ
}

export function prepareSpineParticle(p: Particle) {
  // bU = 1 → head (+lz forward), bU = 0 → tail (-lz). sBody runs
  // 0=head, 1=tail for the anatomy profile.
  const sBody = 1 - p.bU
  // Thorax = gaussian bulge centred at sBody≈0.35 (bulky, hairy front).
  // Abdomen = smooth taper from junction (~0.55) to a blunt point at tail.
  const thoraxPart = Math.exp(-Math.pow((sBody - 0.35) / 0.20, 2))
  const abdomenRamp =
    sBody < 0.55 ? 0.70 :
    0.70 * (1 - Math.pow((sBody - 0.55) / 0.45, 1.6))
  // Combined profile. Head/tail tips converge near zero but a small
  // floor keeps the silhouette continuous instead of pinching off.
  const profile = Math.max(0.12, thoraxPart * 1.05 + abdomenRamp * 0.55)
  const angle = p.bV * Math.PI
  const r = SPINE_RAD * profile
  p.bLocalX = r * Math.cos(angle)
  p.bLocalY = r * Math.sin(angle)
  p.bLocalZ = (p.bU * 2 - 1) * SPINE_HALF

  // Non-rigid body — slow sinusoidal wave travelling along the spine.
  const sV = p.bU * 2 - 1
  p.bMotionPhase = sV * 3.2 + p.hueSeed * 0.8
}
