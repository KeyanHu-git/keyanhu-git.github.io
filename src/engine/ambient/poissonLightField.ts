import type { Particle } from '../core/types'

const TABLE_SIZE = 4096
const TABLE_MASK = TABLE_SIZE - 1

// Brightness has two authored states. Intermediate values exist only while a
// particle travels between fully dark and its original emitted light.
const DARK = 0
const BRIGHT = 1

// Tempo is authored independently from the distribution shape. Scaling every
// dwell and travel duration by the same factor preserves the existing random
// rhythm and safety bounds while making the complete light lifecycle faster.
const LIFECYCLE_TIME_SCALE = 0.70

// A particle rests at either endpoint for a bounded Poisson-distributed time.
const DWELL_MIN_SECONDS = 0.45 * LIFECYCLE_TIME_SCALE
const DWELL_MAX_SECONDS = 4.80 * LIFECYCLE_TIME_SCALE
const DWELL_MEAN_SECONDS = 1.75 * LIFECYCLE_TIME_SCALE

// Full 0 -> 1 or 1 -> 0 travel remains slow enough to read as breathing, not
// blinking. Duration, rather than target brightness, is random.
const TRANSITION_MIN_SECONDS = 1.55 * LIFECYCLE_TIME_SCALE
const TRANSITION_MAX_SECONDS = 4.60 * LIFECYCLE_TIME_SCALE

const uniforms = new Float32Array(TABLE_SIZE)
const poissonDwells = new Float32Array(TABLE_SIZE)
const transitionRates = new Float32Array(TABLE_SIZE)

function buildFiniteRandomTables() {
  let state = 0x6d2b79f5
  const lambda = 1 / DWELL_MEAN_SECONDS
  const cdfMin = 1 - Math.exp(-lambda * DWELL_MIN_SECONDS)
  const cdfMax = 1 - Math.exp(-lambda * DWELL_MAX_SECONDS)

  for (let i = 0; i < TABLE_SIZE; i += 1) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    const unit = ((state >>> 0) + 0.5) / 0x1_0000_0000
    uniforms[i] = unit

    // Inter-arrival times of a Poisson process are exponential. Sampling its
    // conditional CDF gives a continuous distribution without piling values
    // against the lower or upper safety bound.
    const boundedCdf = cdfMin + unit * (cdfMax - cdfMin)
    poissonDwells[i] = -Math.log(1 - boundedCdf) / lambda

    const duration = TRANSITION_MIN_SECONDS
      + (TRANSITION_MAX_SECONDS - TRANSITION_MIN_SECONDS) * unit
    transitionRates[i] = 1 / duration
  }
}

buildFiniteRandomTables()

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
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

interface AmbientLightStats {
  mean: number
  brightTargetShare: number
  movingShare: number
  min: number
  max: number
}

/**
 * Independent dark/bright renewal processes for both atmospheric pools.
 *
 * All state is stored in parallel typed arrays. Ordinary frames only advance
 * one bounded linear ramp; finite-table randomness is consumed solely when a
 * particle leaves or reaches an endpoint. No periodic carrier or per-frame
 * random call can synchronise the field.
 */
export class PoissonAmbientLightField {
  private readonly firstParticle: number
  private readonly count: number

  private readonly light: Float32Array
  private readonly target: Uint8Array
  private readonly moving: Uint8Array
  private readonly rate: Float32Array
  private readonly nextEventAt: Float32Array
  private readonly cursor: Uint16Array
  private readonly stride: Uint16Array

  private nowSeconds = 0
  private deltaSeconds = 0

  constructor(particles: readonly Particle[]) {
    // Pool allocation is contiguous: title first, then butterfly atmosphere,
    // then pure noise. Starting at the first non-title sample captures the
    // visible background field while excluding every glyph particle.
    this.firstParticle = particles.findIndex((particle) => particle.src !== 'title')
    this.count = this.firstParticle < 0 ? 0 : particles.length - this.firstParticle
    this.light = new Float32Array(this.count)
    this.target = new Uint8Array(this.count)
    this.moving = new Uint8Array(this.count)
    this.rate = new Float32Array(this.count)
    this.nextEventAt = new Float32Array(this.count)
    this.cursor = new Uint16Array(this.count)
    this.stride = new Uint16Array(this.count)

    for (let slot = 0; slot < this.count; slot += 1) {
      const particleIndex = this.firstParticle + slot
      const hueBits = Math.floor(particles[particleIndex].hueSeed * 0xffff_ffff) >>> 0
      const seed = hash32(hueBits ^ Math.imul(particleIndex + 1, 0x9e3779b1))
      this.cursor[slot] = seed & TABLE_MASK
      this.stride[slot] = ((seed >>> 16) | 1) & TABLE_MASK

      // Spatial positions are already random, so alternating the initial
      // endpoint gives an exact 1:1 population without forming a screen-space
      // pattern. Random dwell phase prevents a shared first transition.
      const initial = (slot & 1) === 0 ? DARK : BRIGHT
      this.light[slot] = initial
      this.target[slot] = initial
      this.moving[slot] = 0
      this.rate[slot] = this.nextTransitionRate(slot)
      this.nextEventAt[slot] = this.nextDwell(slot) * this.nextUniform(slot)
    }
  }

  prepareStep(deltaSeconds: number, nowSeconds: number) {
    this.deltaSeconds = clamp(deltaSeconds, 0, 0.12)
    this.nowSeconds = nowSeconds
  }

  update(particleIndex: number): number {
    const slot = particleIndex - this.firstParticle
    if (slot < 0 || slot >= this.count) return BRIGHT

    let light = this.light[slot]
    if (this.moving[slot] === 0) {
      if (this.nowSeconds < this.nextEventAt[slot]) return light
      this.target[slot] = this.target[slot] === BRIGHT ? DARK : BRIGHT
      this.rate[slot] = this.nextTransitionRate(slot)
      this.moving[slot] = 1
    }

    const target = this.target[slot]
    const direction = target === BRIGHT ? 1 : -1
    light += direction * this.rate[slot] * this.deltaSeconds

    const arrived = direction > 0 ? light >= BRIGHT : light <= DARK
    if (arrived) {
      light = target
      this.moving[slot] = 0
      this.nextEventAt[slot] = this.nowSeconds + this.nextDwell(slot)
    }

    this.light[slot] = clamp(light, DARK, BRIGHT)
    return this.light[slot]
  }

  stats(): AmbientLightStats {
    if (this.count === 0) {
      return {
        mean: 1,
        brightTargetShare: 0.5,
        movingShare: 0,
        min: 1,
        max: 1,
      }
    }

    let sum = 0
    let brightTargets = 0
    let moving = 0
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    for (let slot = 0; slot < this.count; slot += 1) {
      const value = this.light[slot]
      sum += value
      if (this.target[slot] === BRIGHT) brightTargets += 1
      if (this.moving[slot] !== 0) moving += 1
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    return {
      mean: sum / this.count,
      brightTargetShare: brightTargets / this.count,
      movingShare: moving / this.count,
      min,
      max,
    }
  }

  private nextDwell(slot: number) {
    return poissonDwells[this.nextIndex(slot)]
  }

  private nextTransitionRate(slot: number) {
    return transitionRates[this.nextIndex(slot)]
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
