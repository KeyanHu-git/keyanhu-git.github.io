import { FLAP_BASE, FLAP_AMP, FW_SPAN, HW_SPAN } from '../butterfly/constants'
import {
  butterflyPerspectiveScale,
  butterflyScreenProjection,
  type ButterflyScreenProjection,
} from '../butterfly/target'

interface BodyLike {
  x: number
  y: number
  z: number
  R: Float32Array
}

export interface WingWakeContext {
  cx: number
  cy: number
  depth: number
  scale: number
  wingX: number
  wingY: number
  flapX: number
  flapY: number
  leftX: number
  leftY: number
  rightX: number
  rightY: number
  alongRadius: number
  crossRadius: number
  flapVelocity: number
  pulse: number
}

export interface WingWakeSample {
  x: number
  y: number
  energy: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function setProjectedAxis(
  R: Float32Array, projection: ButterflyScreenProjection, scale: number,
  lx: number, ly: number, lz: number
): [number, number] {
  const x = (R[0] * lx + R[1] * ly + R[2] * lz) * projection.scaleX * scale
  const y = -(R[3] * lx + R[4] * ly + R[5] * lz) * projection.scaleY * scale
  const len = Math.hypot(x, y)
  if (len < 1e-4) return [1, 0]
  return [x / len, y / len]
}

function projectLocal(
  R: Float32Array, projection: ButterflyScreenProjection, scale: number,
  lx: number, ly: number, lz: number
): [number, number] {
  return [
    (R[0] * lx + R[1] * ly + R[2] * lz) * projection.scaleX * scale,
    -(R[3] * lx + R[4] * ly + R[5] * lz) * projection.scaleY * scale
  ]
}

export function createWingWakeContext(body: BodyLike, flapPhi: number, W: number, H: number): WingWakeContext {
  const scale = butterflyPerspectiveScale(body.z, W, H)
  const projection = butterflyScreenProjection(W, H)
  const cx = projection.originX + body.x * projection.scaleX * scale
  const cy = projection.originY - body.y * projection.scaleY * scale
  const [wingX, wingY] = setProjectedAxis(body.R, projection, scale, 1, 0, 0)
  const [flapX, flapY] = setProjectedAxis(body.R, projection, scale, 0, 1, 0)

  const flap = Math.sin(flapPhi)
  const flapVelocity = Math.cos(flapPhi)
  const flapAngle = FLAP_BASE + FLAP_AMP * flap
  const wingCenterRadius = (FW_SPAN * 0.60 + HW_SPAN * 0.45) * 0.5
  const centerX = Math.sin(flapAngle) * wingCenterRadius
  const centerY = Math.cos(flapAngle) * wingCenterRadius
  const [leftDx, leftDy] = projectLocal(body.R, projection, scale, -centerX, centerY, 0)
  const [rightDx, rightDy] = projectLocal(body.R, projection, scale, centerX, centerY, 0)

  const velocityPulse = Math.abs(flapVelocity)
  const downstrokeBias = flapVelocity > 0 ? 1 : 0.64
  return {
    cx,
    cy,
    depth: body.z,
    scale,
    wingX,
    wingY,
    flapX,
    flapY,
    leftX: cx + leftDx,
    leftY: cy + leftDy,
    rightX: cx + rightDx,
    rightY: cy + rightDy,
    alongRadius: clamp(W * 0.105 * scale, 90, 230),
    crossRadius: clamp(H * 0.055 * scale, 36, 92),
    flapVelocity,
    pulse: (0.028 + velocityPulse * 0.075) * downstrokeBias
  }
}

function accumulateWingWake(
  ctx: WingWakeContext,
  x: number,
  y: number,
  seed: number,
  t: number,
  depthGate: number,
  side: -1 | 1,
  wingX: number,
  wingY: number,
  out: WingWakeSample
) {
  const dx = x - wingX
  const dy = y - wingY
  const outwardX = ctx.wingX * side
  const outwardY = ctx.wingY * side
  const u = (dx * outwardX + dy * outwardY) / ctx.alongRadius
  const v = (dx * ctx.flapX + dy * ctx.flapY) / ctx.crossRadius
  const d2 = u * u + v * v
  if (d2 > 1.8) return

  const falloff = Math.exp(-d2 * 2.1)
  const flicker = 0.86 + 0.14 * Math.sin(t * 3.7 + seed * 29.0 + side * 0.8)
  const gust = falloff * ctx.pulse * depthGate * flicker
  const swirlLen = Math.hypot(dx, dy) + 80
  const swirlX = -dy / swirlLen
  const swirlY = dx / swirlLen
  const flapSign = ctx.flapVelocity >= 0 ? 1 : -0.55

  out.x += outwardX * gust * 0.16
    + ctx.flapX * gust * flapSign * 0.10
    + swirlX * gust * side * 0.08
  out.y += outwardY * gust * 0.16
    + ctx.flapY * gust * flapSign * 0.10
    + swirlY * gust * side * 0.08
  out.energy += gust
}

export function sampleWingWake(
  ctx: WingWakeContext,
  x: number,
  y: number,
  depth: number,
  seed: number,
  t: number,
  out: WingWakeSample
) {
  out.x = 0
  out.y = 0
  out.energy = 0
  const depthDelta = depth - ctx.depth
  if (Math.abs(depthDelta) > 0.16) return
  const depthGate = Math.exp(-(depthDelta * depthDelta) / (2 * 0.065 * 0.065))
  accumulateWingWake(ctx, x, y, seed, t, depthGate, -1, ctx.leftX, ctx.leftY, out)
  accumulateWingWake(ctx, x, y, seed, t, depthGate, 1, ctx.rightX, ctx.rightY, out)
  out.energy = Math.min(1, out.energy)
}
