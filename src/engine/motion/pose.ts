// Moved from particles.ts L695-L780 (bodyPose, updateBodyPose, PITCH_K, BANK_K, clamps, LIFT_AMP)
//
// What's here: per-frame body pose composition (yaw/pitch/roll → R matrix, position, flap-coupled lift bob).
// What's NOT here: flap phase integration (./flap.ts), trajectory sampling (./trajectory.ts).
//
// The pose consumes a Trajectory + a FlapState; pass them in. Add new pose channels (e.g., wind drift) here.

import type { Trajectory, TrajectorySample } from './trajectory'
import { flapState } from './flap'
import type { DebugFreezeCfg } from '../debug/freeze'

const PITCH_K     = 1.05
const BANK_K      = 0.8                   // gentler banking on slow orbit
const PITCH_CLAMP = Math.PI / 7
const ROLL_CLAMP  = Math.PI / 4
const LIFT_AMP    = 0.022                 // body lift bob (down-stroke)
const TRAJECTORY_PHASE = 4.6              // start the live orbit in a readable foreground pose
// Real butterflies cruise with a slight nose-up attitude (5-10°) — the
// body is the wing's lift surface, so the body axis sits above the
// flight path. Our R_pitch convention is positive=nose-down, so we
// SUBTRACT to lift the nose.
const PITCH_BIAS_HEAD_UP = Math.PI / 24   // ≈ 7.5° head up

export interface BodyPose {
  x: number
  y: number
  z: number
  R: Float32Array
  flapPhase: number
  pitch: number
  yawRate: number
}

/** Per-frame body pose. Updated once at the top of render().
 *  yawRate and pitch are exposed for the antenna inertial-lag effect. */
export const bodyPose: BodyPose = {
  x: 0, y: 0, z: 0,
  R: new Float32Array(9),           // row-major rotation matrix
  flapPhase: 0,
  pitch: 0,
  yawRate: 0
}

const trajSample: TrajectorySample = {
  x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, ddx: 0, ddz: 0
}

export function updateBodyPose(t: number, traj: Trajectory, debugFreeze: DebugFreezeCfg | null) {
  if (debugFreeze) {
    const yaw = debugFreeze.yaw, pitch = debugFreeze.pitch, roll = debugFreeze.roll
    const cy = Math.cos(yaw),   sy = Math.sin(yaw)
    const cp = Math.cos(pitch), sp = Math.sin(pitch)
    const cr = Math.cos(roll),  sr = Math.sin(roll)
    const R = bodyPose.R
    R[0] = cy * cr + sy * sp * sr
    R[1] = -cy * sr + sy * sp * cr
    R[2] = sy * cp
    R[3] = cp * sr
    R[4] = cp * cr
    R[5] = -sp
    R[6] = -sy * cr + cy * sp * sr
    R[7] = sy * sr + cy * sp * cr
    R[8] = cy * cp
    bodyPose.x = 0
    bodyPose.y = 0
    bodyPose.z = 0
    bodyPose.flapPhase = Math.sin(debugFreeze.flap)
    bodyPose.pitch = pitch
    bodyPose.yawRate = 0
    return
  }
  traj.evaluate(t + TRAJECTORY_PHASE, trajSample)
  const x = trajSample.x * 0.42                 // ±0.42 W
  const y = trajSample.y * 0.22 - 0.06          // ±0.22 H, biased below centre
  const z = trajSample.z * 0.55

  const dx = trajSample.dx
  const dy = trajSample.dy
  const dz = trajSample.dz
  const horizSpeed = Math.sqrt(dx * dx + dz * dz) + 1e-4

  // yaw: facing direction in x-z plane (0 = facing −z = toward camera)
  const yaw = Math.atan2(dx, -dz)

  // pitch: head up / down (clamped — no vertical flying).
  // Cruise bias: SUBTRACT a head-up offset so the body sits with a
  // slight nose-up attitude most of the time (real butterflies cruise
  // like that — the wing-body system needs ~7° AoA for lift).
  let pitch = -Math.atan2(dy * PITCH_K, horizSpeed) - PITCH_BIAS_HEAD_UP
  if (pitch >  PITCH_CLAMP) pitch =  PITCH_CLAMP
  if (pitch < -PITCH_CLAMP) pitch = -PITCH_CLAMP

  // roll: bank into the turn. yaw rate from second-derivative cross.
  const ddx = trajSample.ddx
  const ddz = trajSample.ddz
  const yawRate = (ddx * (-dz) - dx * (-ddz)) / (horizSpeed * horizSpeed)
  let roll = -yawRate * BANK_K
  if (roll >  ROLL_CLAMP) roll =  ROLL_CLAMP
  if (roll < -ROLL_CLAMP) roll = -ROLL_CLAMP

  // flap + lift bob — both derived from the integrated stochastic phase
  const flapPhase = Math.sin(flapState.phi)
  const flapBob = -Math.cos(flapState.phi) * LIFT_AMP

  // Compose R = R_yaw · R_pitch · R_roll. Math derived once on paper;
  // see comment block above.
  const cy = Math.cos(yaw),   sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cr = Math.cos(roll),  sr = Math.sin(roll)
  const R = bodyPose.R
  R[0] = cy * cr + sy * sp * sr
  R[1] = -cy * sr + sy * sp * cr
  R[2] = sy * cp
  R[3] = cp * sr
  R[4] = cp * cr
  R[5] = -sp
  R[6] = -sy * cr + cy * sp * sr
  R[7] = sy * sr + cy * sp * cr
  R[8] = cy * cp

  bodyPose.x = x
  bodyPose.y = y + flapBob
  bodyPose.z = z
  bodyPose.flapPhase = flapPhase
  bodyPose.pitch = pitch
  bodyPose.yawRate = yawRate
}
