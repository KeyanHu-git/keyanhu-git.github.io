import type { Particle, SourceKind } from '../core/types'

export interface Vec2 {
  x: number
  y: number
}

export interface Viewport {
  W: number
  H: number
  dpr: number
}

export type PresetKind =
  | 'text'
  | 'portrait'
  | 'image'
  | 'boundary'
  | 'butterfly'
  | 'flow'

/**
 * Preset layers are semantic target strata, not render z-layers.
 * They let a portrait, boundary, or image field say which sampled
 * points carry edges, dark residuals, high-information anchors, etc.
 */
export type PresetLayer =
  | 'core'
  | 'boundary'
  | 'shadow'
  | 'residual'
  | 'motion'
  | 'ambient'

export interface PresetContext {
  viewport: Viewport
  time: number
  seed: number
}

export interface PresetSample {
  /** CSS-px coordinates, [x0, y0, x1, y1, ...]. */
  points: Float32Array
  /** Optional semantic layer per point. */
  layers?: PresetLayer[]
  /** Optional importance per point. Higher means harder to sacrifice. */
  weights?: Float32Array
  /** Optional boundary normal, [nx0, ny0, nx1, ny1, ...]. */
  normals?: Float32Array
}

export interface TargetAssignment {
  /** Index into PresetSample point arrays. */
  targetIndex: number
  point: Vec2
  layer: PresetLayer
  weight: number
  normal?: Vec2
}

export interface MotionTarget {
  x: number
  y: number
  /** Optional depth/scale channel for fields that carry perspective. */
  scale?: number
  /** Optional preferred velocity, used by richer transport models. */
  vx?: number
  vy?: number
}

export interface MaterialTarget {
  r: number
  g: number
  b: number
  alpha: number
  size: number
}

export interface MotionContext {
  viewport: Viewport
  time: number
  progress: number
}

export interface MotionModel {
  id: string
  resolve(
    particle: Particle,
    assignment: TargetAssignment,
    context: MotionContext
  ): MotionTarget
}

export interface MaterialModel {
  id: string
  resolve(
    particle: Particle,
    assignment: TargetAssignment,
    context: MotionContext
  ): MaterialTarget
}

/**
 * A field preset is a target distribution plus the way that distribution
 * stays alive after arrival. It is deliberately richer than a point cloud:
 * butterfly, portrait, text, and boundary fields all keep their own motion
 * and material grammars.
 */
export interface FieldPreset {
  id: string
  kind: PresetKind
  sample(count: number, context: PresetContext): PresetSample
  motion: MotionModel
  material: MaterialModel
  preferredPools?: SourceKind[]
}
