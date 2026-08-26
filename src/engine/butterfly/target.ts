// Moved from particles.ts (butterflyTarget dispatcher + perspective projection + scatter)
//
// What's here: butterflyTarget(p, t, ctx, out) — dispatches on p.bKind to wing/spine/antenna,
//   then applies body pose rotation, perspective scale, and per-wing scatter jitter.
// What's NOT here: pattern recolour (./pattern.ts), wing/spine/antenna body-local math (./wing.ts, etc.).

import type { Particle } from '../core/types'
import { evaluateSpine } from './spine'
import { evaluateAntenna } from './antenna'
import { evaluateWing } from './wing'
import { evaluateJunction } from './junction'
import { SCATTER_AMP, DEPTH_K } from './constants'

/** Per-frame context passed to butterfly geometry. Holds everything the
 *  branch functions need without reaching out to module-level state in
 *  particles.ts. Pose values come from motion/pose.ts; flap phi from
 *  motion/flap.ts; W/H from the render loop; scatterEnabled toggles the
 *  per-particle wing jitter (off during debug-freeze for unambiguous
 *  silhouette inspection). */
export interface ButterflyContext {
  /** Body-world position. */
  bx: number
  by: number
  bz: number
  /** Row-major 3×3 rotation. */
  R: Float32Array
  /** Antenna inertial-sway inputs. */
  yawRate: number
  pitch: number
  /** Current integrated flap phase φ (radians); wing reads sin(φ - lag). */
  flapPhi: number
  /** Viewport pixel dimensions. */
  W: number
  H: number
  /** Disable per-particle wing scatter (used in debug-freeze). */
  scatterEnabled: boolean
  /** Per-frame projection cache. Prepared once, read by every particle. */
  projectionOriginX: number
  projectionOriginY: number
  projectionScaleX: number
  projectionScaleY: number
  perspectiveScale: number
}

/** Scratch body-local position; reused across calls to avoid GC. */
const local = { x: 0, y: 0, z: 0 }

export interface ButterflyOut {
  x: number
  y: number
  scale: number
}

export interface ButterflyScreenProjection {
  originX: number
  originY: number
  scaleX: number
  scaleY: number
}

/**
 * Desktop uses the original viewport-relative theatre. On compact screens
 * both axes share one physical scale so a portrait viewport cannot stretch
 * the butterfly vertically. The small reduction also leaves breathing room
 * around the moving silhouette instead of turning it into a full-screen wipe.
 */
export function butterflyScreenProjection(W: number, H: number): ButterflyScreenProjection {
  if (Math.min(W, H) < 600) {
    const unit = Math.min(W, H) * 0.74
    return {
      originX: W * 0.5,
      originY: H * (W <= H ? 0.64 : 0.5),
      scaleX: unit,
      scaleY: unit,
    }
  }
  return { originX: W * 0.5, originY: H * 0.5, scaleX: W, scaleY: H }
}

export function butterflyPerspectiveScale(z: number, W: number, H: number): number {
  const maxScale = Math.min(W, H) < 600 ? 1.35 : 1.7
  return Math.max(0.45, Math.min(maxScale, 1 / (1 + z * DEPTH_K)))
}

export function prepareButterflyContext(ctx: ButterflyContext) {
  const projection = butterflyScreenProjection(ctx.W, ctx.H)
  ctx.projectionOriginX = projection.originX
  ctx.projectionOriginY = projection.originY
  ctx.projectionScaleX = projection.scaleX
  ctx.projectionScaleY = projection.scaleY
  ctx.perspectiveScale = butterflyPerspectiveScale(ctx.bz, ctx.W, ctx.H)
}

/**
 * Butterfly target — body-local 3-D → world → perspective screen.
 *
 * Branches on p.bKind:
 *   0 = wing    — flap rotation around forward axis, with radial phase
 *                 lag (root→tip wave), trailing-edge sag, secondary
 *                 flutter. Tip alpha falloff applied later in render.
 *   1 = spine   — fixed body-local axis (radial jitter at head/tail),
 *                 brighter & denser; passive (inherits pose only).
 *   2 = antenna — V-spread + slight upward arc + inertial sway coupled
 *                 to body yawRate / pitch.
 *   3 = junction — thorax fuzz halo bridging wing roots and body
 *                 (body-frame, no flap, no time dep). See ./junction.ts.
 */
export function butterflyTarget(
  p: Particle, t: number, ctx: ButterflyContext, out: ButterflyOut
) {
  if (p.bKind === 1) {
    evaluateSpine(p, t, local)
  } else if (p.bKind === 2) {
    evaluateAntenna(p, ctx, local)
  } else if (p.bKind === 3) {
    evaluateJunction(p, t, local)
  } else {
    evaluateWing(p, t, ctx, local)
  }

  // rotate by body pose
  const R = ctx.R
  // World x/y only (z is collapsed — see scale below)
  const wx = R[0] * local.x + R[1] * local.y + R[2] * local.z
  const wy = R[3] * local.x + R[4] * local.y + R[5] * local.z
  const worldX = ctx.bx + wx
  const worldY = ctx.by + wy

  // Perspective scale. ALL butterfly particles (spine AND wings) use
  // the body-centroid z — the whole butterfly is treated as a single
  // 2-D billboard at one depth. This kills the "conical body" artefact
  // and keeps wings reading as flat sheets identified by edge /
  // silhouette, not by thickness.
  const s = ctx.perspectiveScale

  // Per-particle scatter only for wings (spine should stay crisp)
  let jx = 0, jy = 0
  if (p.bKind === 0 && ctx.scatterEnabled) {
    const phase = p.hueSeed * 41.7
    jx = Math.sin(t * 0.6 + phase)       * SCATTER_AMP * s
    jy = Math.cos(t * 0.7 + phase * 1.3) * SCATTER_AMP * s
  }

  out.x = ctx.projectionOriginX + worldX * ctx.projectionScaleX * s + jx
  out.y = ctx.projectionOriginY - worldY * ctx.projectionScaleY * s + jy
  out.scale = s
}
