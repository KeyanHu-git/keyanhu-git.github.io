export interface AmbientParticleMaterial {
  /** Multiplicative size applied only to butterfly/noise background pools. */
  sizeScale: number
  /** Fraction of the near-field size excess retained above the optical shoulder. */
  largeParticleRetention: number
  /** Per-frame ambient contribution; lower values make its accumulated trail read shorter. */
  trailVisibility: number
}

export const DEFAULT_AMBIENT_PARTICLE_MATERIAL: AmbientParticleMaterial = {
  sizeScale: 1,
  largeParticleRetention: 1,
  trailVisibility: 1,
}

export const FINE_AMBIENT_PARTICLE_MATERIAL: AmbientParticleMaterial = {
  sizeScale: 0.68,
  largeParticleRetention: 0.22,
  // A relative 10% lift over the previous 0.90 keeps the finer grains
  // connected without restoring the old coarse light bands.
  trailVisibility: 0.99,
}

export function clampAmbientParticleMaterial(
  material: AmbientParticleMaterial,
): AmbientParticleMaterial {
  return {
    sizeScale: Math.max(0.5, Math.min(1, material.sizeScale)),
    largeParticleRetention: Math.max(0, Math.min(1, material.largeParticleRetention)),
    trailVisibility: Math.max(0.7, Math.min(1, material.trailVisibility)),
  }
}
