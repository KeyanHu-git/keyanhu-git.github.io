import type { Particle } from '../core/types'

const LIGHT_MIN = 0.62
const LIGHT_MAX = 1.30
const LIGHT_CENTER = 0.96

// Mean multiplicative change per second. Each new target rate receives an
// independent ±30% magnitude variation, as a continuous rate rather than a
// per-frame brightness switch.
const MEAN_RATE = 0.11
const RATE_VARIATION = 0.30
const RATE_RESPONSE_PER_SECOND = 1.65
const RETARGET_MIN_SECONDS = 1.10
const RETARGET_SPAN_SECONDS = 2.30

export interface AmbientLightStats {
  mean: number
  risingShare: number
  min: number
  max: number
}

/**
 * Stateful light field for the pure background-noise pool.
 *
 * All storage is allocated once. Brightness, current rate, target rate and
 * random state occupy parallel typed arrays, which makes each particle update
 * a small pointwise operation. The caller advances a slot only when it also
 * advances that particle's position, keeping material and motion on the same
 * simulation cohort.
 */
export class AmbientLightField {
  readonly firstParticle: number
  readonly count: number

  private readonly light: Float32Array
  private readonly rate: Float32Array
  private readonly targetRate: Float32Array
  private readonly nextRetargetAt: Float32Array
  private readonly randomState: Uint32Array

  constructor(particles: readonly Particle[]) {
    this.firstParticle = particles.findIndex((particle) => particle.src === 'noise')
    this.count = this.firstParticle < 0 ? 0 : particles.length - this.firstParticle
    this.light = new Float32Array(this.count)
    this.rate = new Float32Array(this.count)
    this.targetRate = new Float32Array(this.count)
    this.nextRetargetAt = new Float32Array(this.count)
    this.randomState = new Uint32Array(this.count)

    for (let slot = 0; slot < this.count; slot += 1) {
      const particleIndex = this.firstParticle + slot
      const particleSeed = Math.floor(particles[particleIndex].hueSeed * 0xffff_ffff) >>> 0
      const mixedSeed = (particleSeed ^ Math.imul(particleIndex + 1, 0x9e37_79b1)) >>> 0
      this.randomState[slot] = mixedSeed || 0x6d2b_79f5

      this.light[slot] = LIGHT_MIN + (LIGHT_MAX - LIGHT_MIN) * this.nextRandom(slot)
      // Alternating the initial sign produces an exact 1:1 population split;
      // spatial placement is already random, so no visible index pattern is
      // introduced. Later directions are independently resampled.
      const direction = (slot & 1) === 0 ? -1 : 1
      const magnitude = this.randomRateMagnitude(slot)
      this.rate[slot] = direction * magnitude
      this.targetRate[slot] = direction * magnitude
      this.nextRetargetAt[slot] = this.randomRetargetDelay(slot)
    }
  }

  update(particleIndex: number, deltaSeconds: number, nowSeconds: number): number {
    const slot = particleIndex - this.firstParticle
    if (slot < 0 || slot >= this.count) return 1
    if (deltaSeconds <= 0) return this.light[slot]

    let light = this.light[slot]
    let rate = this.rate[slot]
    let targetRate = this.targetRate[slot]

    if (nowSeconds >= this.nextRetargetAt[slot]) {
      // Random direction with gentle mean reversion: near the centre it is a
      // true coin flip; only the brightness boundaries bias the next trend.
      const displacement = (light - LIGHT_CENTER) / (LIGHT_MAX - LIGHT_MIN)
      const darkenChance = Math.max(0.18, Math.min(0.82, 0.5 + displacement * 1.25))
      const direction = this.nextRandom(slot) < darkenChance ? -1 : 1
      targetRate = direction * this.randomRateMagnitude(slot)
      this.targetRate[slot] = targetRate
      this.nextRetargetAt[slot] = nowSeconds + this.randomRetargetDelay(slot)
    }

    // No transcendental function is needed per frame. The rate itself eases,
    // then becomes a time-normalised multiplicative change to current light.
    const response = Math.min(1, deltaSeconds * RATE_RESPONSE_PER_SECOND)
    rate += (targetRate - rate) * response
    light *= 1 + rate * deltaSeconds

    // Boundaries stop velocity before assigning an inward target. Brightness
    // remains continuous; there is no binary on/off reversal.
    if (light <= LIGHT_MIN) {
      light = LIGHT_MIN
      rate = 0
      this.targetRate[slot] = this.randomRateMagnitude(slot)
      this.nextRetargetAt[slot] = Math.min(
        this.nextRetargetAt[slot],
        nowSeconds + 0.45 + this.nextRandom(slot) * 0.45,
      )
    } else if (light >= LIGHT_MAX) {
      light = LIGHT_MAX
      rate = 0
      this.targetRate[slot] = -this.randomRateMagnitude(slot)
      this.nextRetargetAt[slot] = Math.min(
        this.nextRetargetAt[slot],
        nowSeconds + 0.45 + this.nextRandom(slot) * 0.45,
      )
    }

    this.light[slot] = light
    this.rate[slot] = rate
    return light
  }

  stats(): AmbientLightStats {
    if (this.count === 0) return { mean: 1, risingShare: 0.5, min: 1, max: 1 }
    let sum = 0
    let rising = 0
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    for (let slot = 0; slot < this.count; slot += 1) {
      const value = this.light[slot]
      sum += value
      if (this.rate[slot] >= 0) rising += 1
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    return {
      mean: sum / this.count,
      risingShare: rising / this.count,
      min,
      max,
    }
  }

  private randomRateMagnitude(slot: number): number {
    const variation = 1 - RATE_VARIATION + RATE_VARIATION * 2 * this.nextRandom(slot)
    return MEAN_RATE * variation
  }

  private randomRetargetDelay(slot: number): number {
    return RETARGET_MIN_SECONDS + RETARGET_SPAN_SECONDS * this.nextRandom(slot)
  }

  private nextRandom(slot: number): number {
    let state = this.randomState[slot]
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    this.randomState[slot] = state >>> 0
    return (state >>> 0) / 0x1_0000_0000
  }
}
