// Moved from particles.ts (titleIdx cache, assignFromRandom, assignToOptimal, commitArrival)
//
// What's here: title-pool optimal-transport-ish field assignment.
// What's NOT here: title field generation itself — that's in ../textTargets.ts.

import type { Particle } from '../core/types'
import type { TargetField } from '../textTargets'
import { buildMorphPlan } from '../transport/planner'
import { resolveTitleTransportMode } from '../transport/titleMode'
import type { TransportSource } from '../transport/types'

const TITLE_TRANSPORT_WINDOW = 32

function targetPointIndex(
  slot: number,
  slotCount: number,
  pointCount: number,
  assignment: TargetField['assignment'],
): number {
  if (assignment !== 'stratified') return Math.floor(Math.random() * pointCount)
  // A centred stratified sample covers the complete raster without random
  // replacement. It also degrades evenly when particles outnumber targets.
  return Math.min(pointCount - 1, Math.floor((slot + 0.5) * pointCount / Math.max(1, slotCount)))
}

/** Build the cached index list of title-pool particles. Run once at init. */
export function buildTitleIdx(particles: Particle[]): Int32Array {
  let n = 0
  for (let i = 0; i < particles.length; i++) {
    if (particles[i].src === 'title') n++
  }
  const titleIdx = new Int32Array(n)
  let k = 0
  for (let i = 0; i < particles.length; i++) {
    if (particles[i].src === 'title') titleIdx[k++] = i
  }
  return titleIdx
}

/** Initial / random target assignment — fills the From slot when no
 *  previous field exists to pair against. Title pool only. */
export function assignFromRandom(
  particles: Particle[], titleIdx: Int32Array, field: TargetField
) {
  const total = field.points.length / 2
  for (let k = 0; k < titleIdx.length; k++) {
    const i = titleIdx[k]
    const idx = targetPointIndex(k, titleIdx.length, total, field.assignment) * 2
    particles[i].ltxFrom = field.points[idx]
    particles[i].ltyFrom = field.points[idx + 1]
  }
}

function isValidPlanLength(num: number, plan: {
  particleIds: Int32Array
  toXY: Float32Array
}): boolean {
  return plan.particleIds.length === num && plan.toXY.length === num * 2
}

function hasFiniteTargets(num: number, toXY: Float32Array): boolean {
  for (let k = 0; k < num * 2; k++) {
    if (!Number.isFinite(toXY[k])) return false
  }
  return true
}

function buildHilbertTransportPlan(
  particles: Particle[], titleIdx: Int32Array, field: TargetField
): Float32Array | null {
  const num = titleIdx.length
  const total = field.points.length / 2
  if (num <= 0 || total <= 0) return null

  let maxSourceX = 1
  let maxSourceY = 1
  const sources: TransportSource[] = new Array(num)
  for (let k = 0; k < num; k++) {
    const particleId = titleIdx[k]
    const p = particles[particleId]
    if (p.ltxFrom > maxSourceX) maxSourceX = p.ltxFrom
    if (p.ltyFrom > maxSourceY) maxSourceY = p.ltyFrom
    sources[k] = {
      particleId,
      pool: 'title',
      x: p.ltxFrom,
      y: p.ltyFrom,
    }
  }

  const plan = buildMorphPlan({
    sources,
    target: {
      points: field.points,
      weights: undefined,
      layers: undefined,
    },
    viewport: {
      W: Math.max(1, field.width, maxSourceX),
      H: Math.max(1, field.height, maxSourceY),
      dpr: 1,
    },
    durationMs: 900,
    localRefineWindow: TITLE_TRANSPORT_WINDOW,
    delayForPair: () => 0,
  })
  if (!isValidPlanLength(num, plan) || !hasFiniteTargets(num, plan.toXY)) {
    return null
  }
  return plan.toXY
}

export interface TitleTargetPlan {
  /** Identity of the destination field this immutable plan was built for. */
  field: TargetField
  /** Destination coordinates in titleIdx order. */
  toXY: Float32Array
}

export interface LegacyTitlePlanInput {
  sourceXY: Float32Array
  targetXY: Float32Array
}

/** Snapshot the small immutable inputs that may be transferred to a Worker. */
export function captureLegacyTitlePlanInput(
  particles: Particle[], titleIdx: Int32Array, field: TargetField
): LegacyTitlePlanInput {
  const num = titleIdx.length
  const total = field.points.length / 2
  const sourceXY = new Float32Array(num * 2)
  const targetXY = new Float32Array(num * 2)
  for (let i = 0; i < num; i++) {
    const particle = particles[titleIdx[i]]
    sourceXY[i * 2] = particle.ltxFrom
    sourceXY[i * 2 + 1] = particle.ltyFrom
    const idx = targetPointIndex(i, num, total, field.assignment) * 2
    targetXY[i * 2] = field.points[idx]
    targetXY[i * 2 + 1] = field.points[idx + 1]
  }
  return { sourceXY, targetXY }
}

export function buildLegacyTitlePlanFromInput({
  sourceXY,
  targetXY,
}: LegacyTitlePlanInput): Float32Array {
  const num = sourceXY.length / 2
  const fromOrder = Array.from({ length: num }, (_, i) => i)
  fromOrder.sort((a, b) => (
    sourceXY[a * 2] + sourceXY[a * 2 + 1]
  ) - (
    sourceXY[b * 2] + sourceXY[b * 2 + 1]
  ))

  const toOrder = Array.from({ length: num }, (_, i) => i)
  toOrder.sort((a, b) => (
    targetXY[a * 2] + targetXY[a * 2 + 1]
  ) - (
    targetXY[b * 2] + targetXY[b * 2 + 1]
  ))

  const toXY = new Float32Array(num * 2)
  for (let i = 0; i < num; i++) {
    const particleSlot = fromOrder[i]
    const targetSlot = toOrder[i]
    toXY[particleSlot * 2] = targetXY[targetSlot * 2]
    toXY[particleSlot * 2 + 1] = targetXY[targetSlot * 2 + 1]
  }
  return toXY
}

/**
 * Compute a transport plan without mutating live particle state.
 *
 * O(N log N) pairing can be prepared while a page is being read, then
 * applied in O(N) when a transition starts. Keeping the plan immutable also
 * prevents background preparation from partially changing the visible field.
 */
export function buildTitleTargetPlan(
  particles: Particle[], titleIdx: Int32Array, field: TargetField
): TitleTargetPlan {
  if (resolveTitleTransportMode() === 'hilbert') {
    try {
      const toXY = buildHilbertTransportPlan(particles, titleIdx, field)
      if (toXY) return { field, toXY }
    } catch {
      // Fall back to the proven title transport below.
    }
  }

  const input = captureLegacyTitlePlanInput(particles, titleIdx, field)
  return { field, toXY: buildLegacyTitlePlanFromInput(input) }
}

export function applyTitleTargetPlan(
  particles: Particle[], titleIdx: Int32Array, plan: TitleTargetPlan
) {
  for (let k = 0; k < titleIdx.length; k++) {
    const p = particles[titleIdx[k]]
    p.ltxTo = plan.toXY[k * 2]
    p.ltyTo = plan.toXY[k * 2 + 1]
  }
}

/**
 * Optimal-transport-ish pairing for the To slot.
 *
 * We approximate OT (Hungarian-cost) with a sorted-projection match:
 * each From target and each newly sampled To target is keyed by
 * (x + y) and the two lists are sorted by that key. Pairing index-by-
 * index then gives a *monotonic* assignment — particles in the
 * top-left of the old word travel to the top-left of the new word, and
 * so on. On strictly 1-D distributions this is exactly the OT plan;
 * on 2-D mask point clouds it is empirically within a few percent of
 * the true minimum and runs in O(N log N) — fast enough to do once at
 * each transition start.
 */
export function assignToOptimal(
  particles: Particle[], titleIdx: Int32Array, field: TargetField
) {
  applyTitleTargetPlan(particles, titleIdx, buildTitleTargetPlan(particles, titleIdx, field))
}

/** Called when the controller commits — the previous `nextField` is
 *  now the `currentField`. Title particles are already sitting on
 *  their ltxTo coordinates, so we copy To→From without re-sampling. */
export function commitArrival(particles: Particle[], titleIdx: Int32Array) {
  for (let k = 0; k < titleIdx.length; k++) {
    const p = particles[titleIdx[k]]
    p.ltxFrom = p.ltxTo
    p.ltyFrom = p.ltyTo
  }
}
