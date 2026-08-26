// Moved from particles.ts (bKind===2 branch of butterflyTarget)
//
// What's here: antenna geometry — V-spread + slight upward arc + inertial sway coupled to body yawRate/pitch.
// What's NOT here: body pose — pose values (yawRate, pitch) come in via context.

import type { Particle } from '../core/types'
import type { ButterflyContext } from './target'
import {
  SPINE_HALF, ANT_LEN, ANT_SIDE, ANT_UP, ANT_DROOP,
  ANT_INERTIA_X, ANT_INERTIA_Y
} from './constants'

export function evaluateAntenna(
  p: Particle, ctx: ButterflyContext, out: { x: number; y: number; z: number }
) {
  out.x = p.bLocalX - ctx.yawRate * ANT_INERTIA_X * p.bBend
  out.y = p.bLocalY - ctx.pitch * ANT_INERTIA_Y * p.bBend
  out.z = p.bLocalZ
}

export function prepareAntennaParticle(p: Particle) {
  // Soft, elegant hair from head (u=0) to tip (u=1):
  //   1. Stem: sweeps sideways (u^1.2) + droops DOWN under gravity
  //      (-u^1.5). The downward curl is the gravity cue.
  //   2. Inertial sway: tip lags body angular motion (yawRate, pitch)
  //      with u² envelope — base rigid, tip whip-flex.
  // No wobble — antennae stay clean curves; the inertial sway is the
  // only motion, and it's coupled to the body's actual flight.
  const u = p.bU
  p.bBend = u * u                                 // 0 at base, 1 at tip
  // Forward extension is shortened so the V-spread reads — antennae
  // splay outward (lx) more than they reach ahead (lz). The lz term
  // still grows so they project as a forward-pointing V, not a "T".
  p.bLocalZ = SPINE_HALF + ANT_LEN * Math.pow(u, 0.85)

  p.bLocalX = p.bSide * ANT_SIDE * Math.pow(u, 1.1) + p.bV * 0.003 * (1 - u * 0.5)
  // Slight upward arc — gives the antenna a visible offset from the
  // body-xz plane on top-view, plus a hint of clubbed tip.
  p.bLocalY = ANT_UP * Math.pow(u, 1.4) - ANT_DROOP * Math.pow(u, 1.5)
}
