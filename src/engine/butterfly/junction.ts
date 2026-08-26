// Junction halo — soft thorax fuzz bridging body and wing roots.
//
// What's here: bKind===3 body-local geometry. Two gaussian z-clusters at
//   FW_ROOT_Z / HW_ROOT_Z, radial spray from thorax surface outward with
//   inner-density bias. NO flap coupling (pure body frame).
// What's NOT here: pose application (target.ts wraps), palette (loop.ts).
//
// Particle field reuse (set at allocation, see pools/init.ts):
//   • p.bSide ±1 — which gaussian cluster: +1 = forewing root (+z),
//                  −1 = hindwing root (−z). 50/50 split.
//   • p.bU ∈ [0,1] — uniform u₁ for Box-Muller z-gaussian offset.
//   • p.bV ∈ [0,1] — radial u; squared for inner-bias (more particles
//                   hug the thorax surface).
//   • p.hueSeed ∈ [0,1) — dual duty: azimuth angle (hueSeed·2π) AND
//                          colour seed (pickHue is fine with the same).

import type { Particle } from '../core/types'
import { FOREWING_ROOT_Z, HINDWING_ROOT_Z } from '../core/coord'
import { SPINE_RAD, JUNCTION_SIGMA_Z, JUNCTION_RAD_MAX } from './constants'

export function evaluateJunction(
  p: Particle, _t: number, out: { x: number; y: number; z: number }
) {
  out.x = p.bLocalX
  out.y = p.bLocalY
  out.z = p.bLocalZ
}

export function prepareJunctionParticle(p: Particle) {
  const center = p.bSide > 0 ? FOREWING_ROOT_Z : HINDWING_ROOT_Z
  // Box-Muller-ish gaussian z offset. p.bU ∈ [0,1]; clamp away from 0
  // to avoid log(0). cos(2π·hueSeed) gives the second uniform.
  const u1 = Math.max(1e-4, p.bU)
  const g  = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * p.hueSeed)
  p.bLocalZ = center + g * JUNCTION_SIGMA_Z

  // Radial spray: r ∈ [SPINE_RAD, JUNCTION_RAD_MAX] with u² for inner-bias.
  const u = p.bV
  const r = SPINE_RAD + (JUNCTION_RAD_MAX - SPINE_RAD) * u * u

  // Azimuth: full 2π circle. hueSeed already used for gaussian phase;
  // use a decorrelating multiplier so colour band ≠ azimuth band.
  const theta = p.hueSeed * Math.PI * 2 * 1.7 + (p.bSide > 0 ? 0 : Math.PI * 0.5)
  p.bLocalX = r * Math.cos(theta)
  p.bLocalY = r * Math.sin(theta)
}
