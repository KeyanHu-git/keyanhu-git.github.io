import type { SourceKind } from '../core/types'
import type { FieldPreset, PresetLayer, PresetSample, Vec2, Viewport } from '../presets/types'

export interface PoolSelector {
  pools: SourceKind[]
}

export type MorphMode =
  | 'flow'
  | 'diffusion'
  | 'boundary-lock'
  | 'cross-modal'

export interface TransportSource {
  particleId: number
  pool: SourceKind
  x: number
  y: number
  weight?: number
}

export interface TransportTarget {
  targetIndex: number
  x: number
  y: number
  layer: PresetLayer
  weight: number
}

export interface MorphRequest {
  from: PoolSelector
  to: FieldPreset
  mode: MorphMode
  durationMs: number
  /** Soft source-pool identity after arrival; omitted means no adoption. */
  adoptPool?: SourceKind
}

export interface MorphPlan {
  particleIds: Int32Array
  fromXY: Float32Array
  toXY: Float32Array
  delay: Float32Array
  targetIndex: Int32Array
  targetWeight: Float32Array
  targetLayers: PresetLayer[]
  durationMs: number
}

export interface BuildMorphPlanInput {
  sources: TransportSource[]
  target: PresetSample
  viewport: Viewport
  durationMs: number
  localRefineWindow?: number
  delayForPair?: (source: TransportSource, target: TransportTarget, pairIndex: number) => number
}

export interface TransportPlanner {
  build(input: BuildMorphPlanInput): MorphPlan
}

export interface RankedPoint extends Vec2 {
  rank: number
  index: number
}
