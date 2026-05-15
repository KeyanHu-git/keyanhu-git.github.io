import { hilbertIndexUnit, normalizeX, normalizeY } from './hilbert'
import type {
  BuildMorphPlanInput,
  MorphPlan,
  RankedPoint,
  TransportPlanner,
  TransportTarget,
} from './types'
import type { PresetLayer, PresetSample, Viewport } from '../presets/types'

const DEFAULT_WINDOW = 32

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx
  const dy = ay - by
  return dx * dx + dy * dy
}

function hash01(n: number): number {
  let x = n | 0
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  return ((x >>> 0) % 10000) / 10000
}

function makeRankedPoint(x: number, y: number, index: number, viewport: Viewport): RankedPoint {
  return {
    x,
    y,
    index,
    rank: hilbertIndexUnit(normalizeX(x, viewport.W), normalizeY(y, viewport.H)),
  }
}

function layerAt(sample: PresetSample, pointIndex: number): PresetLayer {
  return sample.layers?.[pointIndex] ?? 'core'
}

function weightAt(sample: PresetSample, pointIndex: number): number {
  return sample.weights?.[pointIndex] ?? 1
}

function targetPointIndex(i: number, requestedCount: number, sampleCount: number): number {
  if (sampleCount <= 0) return 0
  if (sampleCount >= requestedCount) return Math.min(sampleCount - 1, Math.floor(i * sampleCount / requestedCount))
  return Math.floor(hash01(i * 1103515245 + requestedCount) * sampleCount)
}

function materializeTargets(sample: PresetSample, count: number, viewport: Viewport): TransportTarget[] {
  const sampleCount = Math.floor(sample.points.length / 2)
  const targets: TransportTarget[] = []
  for (let i = 0; i < count; i++) {
    const pointIndex = targetPointIndex(i, count, sampleCount)
    const x = sample.points[pointIndex * 2] ?? viewport.W / 2
    const y = sample.points[pointIndex * 2 + 1] ?? viewport.H / 2
    targets.push({
      targetIndex: pointIndex,
      x,
      y,
      layer: layerAt(sample, pointIndex),
      weight: weightAt(sample, pointIndex),
    })
  }
  return targets
}

function solveHungarian(cost: Float64Array, n: number): Int32Array {
  const u = new Float64Array(n + 1)
  const v = new Float64Array(n + 1)
  const p = new Int32Array(n + 1)
  const way = new Int32Array(n + 1)

  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = new Float64Array(n + 1)
    minv.fill(Number.POSITIVE_INFINITY)
    const used = new Uint8Array(n + 1)

    do {
      used[j0] = 1
      const i0 = p[j0]
      let delta = Number.POSITIVE_INFINITY
      let j1 = 0

      for (let j = 1; j <= n; j++) {
        if (used[j]) continue
        const cur = cost[(i0 - 1) * n + (j - 1)] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }

      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta
          v[j] -= delta
        } else {
          minv[j] -= delta
        }
      }
      j0 = j1
    } while (p[j0] !== 0)

    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0 !== 0)
  }

  const assignment = new Int32Array(n)
  for (let j = 1; j <= n; j++) {
    assignment[p[j] - 1] = j - 1
  }
  return assignment
}

function refineWindow(
  sourceOrder: RankedPoint[],
  targetOrder: RankedPoint[],
  start: number,
  end: number
) {
  const n = end - start
  if (n <= 1) return

  const cost = new Float64Array(n * n)
  for (let r = 0; r < n; r++) {
    const src = sourceOrder[start + r]
    for (let c = 0; c < n; c++) {
      const tgt = targetOrder[start + c]
      cost[r * n + c] = dist2(src.x, src.y, tgt.x, tgt.y)
    }
  }

  const assignment = solveHungarian(cost, n)
  const originalTargets = targetOrder.slice(start, end)
  for (let r = 0; r < n; r++) {
    targetOrder[start + r] = originalTargets[assignment[r]]
  }
}

function refineLocally(sourceOrder: RankedPoint[], targetOrder: RankedPoint[], windowSize: number) {
  const safeWindow = Math.max(2, Math.floor(windowSize))
  for (let start = 0; start < sourceOrder.length; start += safeWindow) {
    refineWindow(sourceOrder, targetOrder, start, Math.min(start + safeWindow, sourceOrder.length))
  }
}

export function buildMorphPlan(input: BuildMorphPlanInput): MorphPlan {
  const count = input.sources.length
  const particleIds = new Int32Array(count)
  const fromXY = new Float32Array(count * 2)
  const toXY = new Float32Array(count * 2)
  const delay = new Float32Array(count)
  const targetIndex = new Int32Array(count)
  const targetWeight = new Float32Array(count)
  const targetLayers: PresetLayer[] = new Array(count)

  if (count === 0) {
    return {
      particleIds,
      fromXY,
      toXY,
      delay,
      targetIndex,
      targetWeight,
      targetLayers,
      durationMs: input.durationMs,
    }
  }

  const targets = materializeTargets(input.target, count, input.viewport)
  const sourceOrder = input.sources
    .map((source, index) => makeRankedPoint(source.x, source.y, index, input.viewport))
    .sort((a, b) => a.rank - b.rank)
  const targetOrder = targets
    .map((target, index) => makeRankedPoint(target.x, target.y, index, input.viewport))
    .sort((a, b) => a.rank - b.rank)

  refineLocally(sourceOrder, targetOrder, input.localRefineWindow ?? DEFAULT_WINDOW)

  for (let rankIndex = 0; rankIndex < count; rankIndex++) {
    const sourceRef = sourceOrder[rankIndex]
    const targetRef = targetOrder[rankIndex]
    const source = input.sources[sourceRef.index]
    const target = targets[targetRef.index]
    const out = sourceRef.index
    const fallbackDelay = hash01(source.particleId) * 0.32

    particleIds[out] = source.particleId
    fromXY[out * 2] = source.x
    fromXY[out * 2 + 1] = source.y
    toXY[out * 2] = target.x
    toXY[out * 2 + 1] = target.y
    targetIndex[out] = target.targetIndex
    targetWeight[out] = target.weight
    targetLayers[out] = target.layer
    delay[out] = input.delayForPair?.(source, target, rankIndex) ?? fallbackDelay
  }

  return {
    particleIds,
    fromXY,
    toXY,
    delay,
    targetIndex,
    targetWeight,
    targetLayers,
    durationMs: input.durationMs,
  }
}

export const hilbertHungarianTransportPlanner: TransportPlanner = {
  build: buildMorphPlan,
}
