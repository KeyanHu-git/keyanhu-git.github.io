// Cross-pool interaction registry (extension point).
//
// What's here: an empty registry today. Each registered Interaction.apply() runs once per frame,
//   after pose/flap update and before per-particle force application (see ./loop.ts).
// What's NOT here: anything pool-specific.
//
// Future use: register e.g. "butterfly-disturbs-noise" (wing tip → flow field perturbation),
// "title-attracts-stragglers" (settled title glyphs pull nearby noise particles), etc.

import type { Particle } from '../core/types'

export interface Interaction {
  name: string
  apply(particles: Particle[], t: number): void
}

const registered: Interaction[] = []

export function registerInteraction(i: Interaction) {
  registered.push(i)
}

export function runInteractions(particles: Particle[], t: number) {
  for (const i of registered) i.apply(particles, t)
}
