import type { Particle } from '../core/types'
import { prepareAntennaParticle } from './antenna'
import { prepareJunctionParticle } from './junction'
import { prepareSpineParticle } from './spine'
import { prepareWingParticle } from './wing'

/** Compile body-local values that never change during a particle's life. */
export function prepareButterflyGeometry(p: Particle) {
  if (p.bKind === 1) prepareSpineParticle(p)
  else if (p.bKind === 2) prepareAntennaParticle(p)
  else if (p.bKind === 3) prepareJunctionParticle(p)
  else prepareWingParticle(p)
}
