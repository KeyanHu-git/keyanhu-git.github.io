import type { Particle } from '../core/types'

// Avoid binary star-like ignition. Dark particles retain a faint continuous
// trace, while bright particles never spike to the old full-energy ceiling.
const DARK_MIN = 0.10
const DARK_MAX = 0.28
const LIGHT_MIN = 0.48
const LIGHT_MAX = 0.78
// State changes are measured in travelled pixels, not wall-clock time. A
// particle whose simulation cohort is resting therefore cannot flicker at a
// fixed coordinate; light evolves only while material actually moves.
const DWELL_MIN_DISTANCE = 18
const DWELL_MAX_DISTANCE = 110
const TRANSITION_MIN_DISTANCE = 160
const TRANSITION_MAX_DISTANCE = 460

function seededRandom(particle: Particle) {
  // One deterministic random draw per state change. This is deliberately not
  // sampled every frame: the resulting signal is irregular but continuous.
  particle.ambientRngState = (
    Math.imul(particle.ambientRngState, 1664525) + 1013904223
  ) >>> 0
  return particle.ambientRngState / 0x100000000
}

function randomBetween(particle: Particle, min: number, max: number) {
  return min + (max - min) * seededRandom(particle)
}

function smootherStep(value: number) {
  const x = Math.max(0, Math.min(1, value))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export function initialiseStochasticLight(particle: Particle, initiallyLight: boolean) {
  particle.ambientLightState = initiallyLight ? 1 : 0
  const value = initiallyLight
    ? randomBetween(particle, LIGHT_MIN, LIGHT_MAX)
    : randomBetween(particle, DARK_MIN, DARK_MAX)
  particle.ambientLight = value
  particle.ambientLightFrom = value
  particle.ambientLightTo = value
  particle.ambientTravel = 0
  particle.ambientLastX = particle.x
  particle.ambientLastY = particle.y
  particle.ambientTransitionStartDistance = 0
  particle.ambientTransitionEndDistance = 0
  particle.ambientNextTransitionDistance = randomBetween(
    particle,
    DWELL_MIN_DISTANCE,
    DWELL_MAX_DISTANCE,
  )
}

export function sampleStochasticLight(particle: Particle) {
  const dx = particle.x - particle.ambientLastX
  const dy = particle.y - particle.ambientLastY
  particle.ambientLastX = particle.x
  particle.ambientLastY = particle.y
  // Ignore toroidal edge-wrap teleports and cap unusually large catch-up
  // steps. Neither should rush a particle through an entire light phase.
  const travelled = Math.abs(dx) > 80 || Math.abs(dy) > 80
    ? 0
    : Math.min(12, Math.hypot(dx, dy))
  particle.ambientTravel += travelled

  if (particle.ambientTravel >= particle.ambientNextTransitionDistance) {
    particle.ambientLightState = particle.ambientLightState === 1 ? 0 : 1
    particle.ambientLightFrom = particle.ambientLight
    particle.ambientLightTo = particle.ambientLightState === 1
      ? randomBetween(particle, LIGHT_MIN, LIGHT_MAX)
      : randomBetween(particle, DARK_MIN, DARK_MAX)
    particle.ambientTransitionStartDistance = particle.ambientTravel
    particle.ambientTransitionEndDistance = particle.ambientTravel + randomBetween(
      particle,
      TRANSITION_MIN_DISTANCE,
      TRANSITION_MAX_DISTANCE,
    )
    particle.ambientNextTransitionDistance = particle.ambientTransitionEndDistance
      + randomBetween(particle, DWELL_MIN_DISTANCE, DWELL_MAX_DISTANCE)
  }

  if (particle.ambientTravel < particle.ambientTransitionEndDistance) {
    const progress = (
      particle.ambientTravel - particle.ambientTransitionStartDistance
    ) / Math.max(
      0.001,
      particle.ambientTransitionEndDistance - particle.ambientTransitionStartDistance,
    )
    const eased = smootherStep(progress)
    particle.ambientLight = particle.ambientLightFrom
      + (particle.ambientLightTo - particle.ambientLightFrom) * eased
  } else {
    particle.ambientLight = particle.ambientLightTo
  }
  return particle.ambientLight
}
