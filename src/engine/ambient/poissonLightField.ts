import type { Particle } from '../core/types'

const TABLE_SIZE = 4096
const TABLE_MASK = TABLE_SIZE - 1

// The light field is intentionally bounded. It may breathe visibly, but it
// never becomes an on/off gate for the underlying particle.
const LIGHT_MIN = 0.66
const LIGHT_MAX = 1.18
const LIGHT_CENTER = 0.92
const INITIAL_MIN = 0.78
const INITIAL_MAX = 1.06

const TARGET_STEP_MIN = 0.07
const TARGET_STEP_MAX = 0.25
const EVENT_WAIT_MIN_SECONDS = 0.65
const EVENT_WAIT_MAX_SECONDS = 5.80
const EVENT_WAIT_MEAN_SECONDS = 2.65
const MAX_LIGHT_CHANGE_PER_SECOND = 0.20

// A small finite family of response times lets a whole simulation cohort
// share precomputed interpolation factors. Particles still choose buckets
// independently, so the field has no common visible rhythm.
const RESPONSE_SECONDS = new Float32Array([
  0.72, 0.90, 1.12, 1.38, 1.70, 2.08, 2.56, 3.15,
])

const uniforms = new Float32Array(TABLE_SIZE)
const poissonWaits = new Float32Array(TABLE_SIZE)

function buildFiniteRandomTables() {
  let state = 0x6d2b79f5
  const lambda = 1 / EVENT_WAIT_MEAN_SECONDS
  const cdfMin = 1 - Math.exp(-lambda * EVENT_WAIT_MIN_SECONDS)
  const cdfMax = 1 - Math.exp(-lambda * EVENT_WAIT_MAX_SECONDS)

  for (let i = 0; i < TABLE_SIZE; i += 1) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    const unit = ((state >>> 0) + 0.5) / 0x1_0000_0000
    uniforms[i] = unit

    // A Poisson event process has exponentially distributed inter-arrival
    // times. Sampling the conditional CDF avoids piles at either clamp while
    // still enforcing strict lower and upper bounds.
    const boundedCdf = cdfMin + unit * (cdfMax - cdfMin)
    poissonWaits[i] = -Math.log(1 - boundedCdf) / lambda
  }
}

buildFiniteRandomTables()

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function mix(from: number, to: number, amount: number) {
  return from + (to - from) * amount
}

function hash32(value: number) {
  let next = value >>> 0
  next ^= next >>> 16
  next = Math.imul(next, 0x7feb352d)
  next ^= next >>> 15
  next = Math.imul(next, 0x846ca68b)
  next ^= next >>> 16
  return next >>> 0
}

export interface AmbientLightStats {
  mean: number
  risingShare: number
  min: number
  max: number
}

/**
 * Bounded, event-driven light for the contiguous pure-noise particle tail.
 *
 * Storage is structure-of-arrays so every active simulation cohort performs
 * a compact pointwise update. Random values come from one finite table; each
 * particle owns an odd stride through it, producing a long deterministic
 * sequence without per-frame random calls or synchronised cycles.
 */
export class PoissonAmbientLightField {
  readonly firstParticle: number
  readonly count: number

  private readonly light: Float32Array
  private readonly target: Float32Array
  private readonly responseBucket: Uint8Array
  private readonly nextEventAt: Float32Array
  private readonly cursor: Uint16Array
  private readonly stride: Uint16Array
  private readonly responseBlend = new Float32Array(RESPONSE_SECONDS.length)

  private nowSeconds = 0
  private maxStep = 0

  constructor(particles: readonly Particle[]) {
    this.firstParticle = particles.findIndex((particle) => particle.src === 'noise')
    this.count = this.firstParticle < 0 ? 0 : particles.length - this.firstParticle
    this.light = new Float32Array(this.count)
    this.target = new Float32Array(this.count)
    this.responseBucket = new Uint8Array(this.count)
    this.nextEventAt = new Float32Array(this.count)
    this.cursor = new Uint16Array(this.count)
    this.stride = new Uint16Array(this.count)

    for (let slot = 0; slot < this.count; slot += 1) {
      const particleIndex = this.firstParticle + slot
      const hueBits = Math.floor(particles[particleIndex].hueSeed * 0xffff_ffff) >>> 0
      const seed = hash32(hueBits ^ Math.imul(particleIndex + 1, 0x9e3779b1))
      this.cursor[slot] = seed & TABLE_MASK
      // Odd strides are coprime to the power-of-two table length, so each
      // particle traverses every table entry before repeating.
      this.stride[slot] = ((seed >>> 16) | 1) & TABLE_MASK

      const initial = mix(INITIAL_MIN, INITIAL_MAX, this.nextUniform(slot))
      this.light[slot] = initial
      this.target[slot] = initial
      this.responseBucket[slot] = Math.floor(
        this.nextUniform(slot) * RESPONSE_SECONDS.length,
      )
      this.chooseTarget(slot, initial)
      // Random phase prevents the first event from forming a start-up wave.
      this.nextEventAt[slot] = this.nextWait(slot) * this.nextUniform(slot)
    }
  }

  /** Prepare interpolation coefficients once for the whole active cohort. */
  prepareStep(deltaSeconds: number, nowSeconds: number) {
    const safeDelta = clamp(deltaSeconds, 0, 0.12)
    this.nowSeconds = nowSeconds
    this.maxStep = MAX_LIGHT_CHANGE_PER_SECOND * safeDelta
    for (let bucket = 0; bucket < RESPONSE_SECONDS.length; bucket += 1) {
      this.responseBlend[bucket] = 1 - Math.exp(
        -safeDelta / RESPONSE_SECONDS[bucket],
      )
    }
  }

  update(particleIndex: number): number {
    const slot = particleIndex - this.firstParticle
    if (slot < 0 || slot >= this.count) return 1

    let light = this.light[slot]
    if (this.nowSeconds >= this.nextEventAt[slot]) {
      this.chooseTarget(slot, light)
      this.nextEventAt[slot] = this.nowSeconds + this.nextWait(slot)
    }

    const desiredStep = (this.target[slot] - light) *
      this.responseBlend[this.responseBucket[slot]]
    light += clamp(desiredStep, -this.maxStep, this.maxStep)
    light = clamp(light, LIGHT_MIN, LIGHT_MAX)
    this.light[slot] = light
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
      if (this.target[slot] >= value) rising += 1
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

  private chooseTarget(slot: number, light: number) {
    // Near the centre this is an unbiased choice. The bounds introduce only
    // enough mean reversion to keep the population energy stable over time.
    const centreBias = (LIGHT_CENTER - light) / (LIGHT_MAX - LIGHT_MIN)
    const riseChance = clamp(0.5 + centreBias * 0.62, 0.30, 0.70)
    const direction = this.nextUniform(slot) < riseChance ? 1 : -1
    const magnitude = mix(TARGET_STEP_MIN, TARGET_STEP_MAX, this.nextUniform(slot))
    let target = clamp(light + direction * magnitude, LIGHT_MIN, LIGHT_MAX)

    // A target trapped against the nearest bound would create a long static
    // tail. Reflect that rare event inward without changing current light.
    if (Math.abs(target - light) < TARGET_STEP_MIN * 0.45) {
      target = clamp(light - direction * magnitude, LIGHT_MIN, LIGHT_MAX)
    }

    this.target[slot] = target
    this.responseBucket[slot] = Math.min(
      RESPONSE_SECONDS.length - 1,
      Math.floor(this.nextUniform(slot) * RESPONSE_SECONDS.length),
    )
  }

  private nextWait(slot: number) {
    return poissonWaits[this.nextIndex(slot)]
  }

  private nextUniform(slot: number) {
    return uniforms[this.nextIndex(slot)]
  }

  private nextIndex(slot: number) {
    const index = this.cursor[slot]
    this.cursor[slot] = (index + this.stride[slot]) & TABLE_MASK
    return index
  }
}
