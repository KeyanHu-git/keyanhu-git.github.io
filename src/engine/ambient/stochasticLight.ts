import type { Particle } from '../core/types'

// Avoid binary star-like ignition. Dark particles retain a faint continuous
// trace, while bright particles never spike to the old full-energy ceiling.
const DARK_MIN = 0.10
const DARK_MAX = 0.28
const LIGHT_MIN = 0.48
const LIGHT_MAX = 0.78
// Most of a particle's life is now spent travelling between states rather
// than sitting at a fixed screen position and then switching quickly.
const DWELL_MIN_S = 0.25
const DWELL_MAX_S = 2.2
const TRANSITION_MIN_S = 2.2
const TRANSITION_MAX_S = 6.0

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
  particle.ambientTransitionStartedAt = 0
  particle.ambientTransitionEndsAt = 0
  particle.ambientNextTransitionAt = randomBetween(
    particle,
    DWELL_MIN_S,
    DWELL_MAX_S,
  )
}

export function sampleStochasticLight(particle: Particle, timeSeconds: number) {
  if (timeSeconds >= particle.ambientNextTransitionAt) {
    particle.ambientLightState = particle.ambientLightState === 1 ? 0 : 1
    particle.ambientLightFrom = particle.ambientLight
    particle.ambientLightTo = particle.ambientLightState === 1
      ? randomBetween(particle, LIGHT_MIN, LIGHT_MAX)
      : randomBetween(particle, DARK_MIN, DARK_MAX)
    particle.ambientTransitionStartedAt = timeSeconds
    particle.ambientTransitionEndsAt = timeSeconds + randomBetween(
      particle,
      TRANSITION_MIN_S,
      TRANSITION_MAX_S,
    )
    particle.ambientNextTransitionAt = particle.ambientTransitionEndsAt
      + randomBetween(particle, DWELL_MIN_S, DWELL_MAX_S)
  }

  if (timeSeconds < particle.ambientTransitionEndsAt) {
    const progress = (
      timeSeconds - particle.ambientTransitionStartedAt
    ) / Math.max(0.001, particle.ambientTransitionEndsAt - particle.ambientTransitionStartedAt)
    const eased = smootherStep(progress)
    particle.ambientLight = particle.ambientLightFrom
      + (particle.ambientLightTo - particle.ambientLightFrom) * eased
  } else {
    particle.ambientLight = particle.ambientLightTo
  }
  return particle.ambientLight
}
