import type { Particle } from '../core/types'
import type {
  MaterialTarget,
  MotionContext,
  MotionTarget,
  TargetAssignment,
} from '../presets/types'

export interface BehaviorWeights {
  /** How much of the source pool's native motion is retained. */
  source: number
  /** How much of the transport path is currently steering the particle. */
  transport: number
  /** How much of the target field's own motion has been adopted. */
  target: number
}

export interface BehaviorFrame {
  motion: MotionTarget
  material: MaterialTarget
}

export interface FieldBehavior {
  id: string
  resolve(
    particle: Particle,
    assignment: TargetAssignment,
    context: MotionContext
  ): BehaviorFrame
}

export interface BehaviorComposer {
  compose(
    source: BehaviorFrame,
    transport: BehaviorFrame,
    target: BehaviorFrame,
    weights: BehaviorWeights
  ): BehaviorFrame
}

function normWeights(weights: BehaviorWeights): BehaviorWeights {
  const total = weights.source + weights.transport + weights.target
  if (total <= 1e-6) return { source: 0, transport: 1, target: 0 }
  return {
    source: weights.source / total,
    transport: weights.transport / total,
    target: weights.target / total,
  }
}

function mix3(a: number, b: number, c: number, weights: BehaviorWeights): number {
  return a * weights.source + b * weights.transport + c * weights.target
}

export const weightedBehaviorComposer: BehaviorComposer = {
  compose(source, transport, target, weights) {
    const w = normWeights(weights)
    const scale = mix3(
      source.motion.scale ?? 1,
      transport.motion.scale ?? 1,
      target.motion.scale ?? 1,
      w
    )
    const vx = mix3(source.motion.vx ?? 0, transport.motion.vx ?? 0, target.motion.vx ?? 0, w)
    const vy = mix3(source.motion.vy ?? 0, transport.motion.vy ?? 0, target.motion.vy ?? 0, w)

    return {
      motion: {
        x: mix3(source.motion.x, transport.motion.x, target.motion.x, w),
        y: mix3(source.motion.y, transport.motion.y, target.motion.y, w),
        scale,
        vx,
        vy,
      },
      material: {
        r: mix3(source.material.r, transport.material.r, target.material.r, w),
        g: mix3(source.material.g, transport.material.g, target.material.g, w),
        b: mix3(source.material.b, transport.material.b, target.material.b, w),
        alpha: mix3(source.material.alpha, transport.material.alpha, target.material.alpha, w),
        size: mix3(source.material.size, transport.material.size, target.material.size, w),
      },
    }
  },
}
