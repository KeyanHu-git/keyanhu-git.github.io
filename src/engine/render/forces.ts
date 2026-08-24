// Moved from particles.ts (per-particle target/force/integrate inner body)
//
// What's here: flow-field force, target-binding spring, mouse repel, damping, integrator, edge wrap.
// What's NOT here: target resolution (that runs before this; title/butterfly targets resolved in loop.ts).

import type { Particle } from '../core/types'

export interface ForcesContext {
  /** Resolved absolute target x (only used if hasAbsTarget). */
  atx: number
  /** Resolved absolute target y. */
  aty: number
  /** Whether the particle has an absolute target this frame. */
  hasAbsTarget: boolean
  /** Sampled flow-field vector at the particle's position. */
  fx: number
  fy: number
  /** Smoothed bind value (0..1). */
  bindCur: number
  /** True iff a nextField transition is in progress. */
  inFlight: boolean
  /** Smooth 0..1 transition force weight; avoids a binary arrival snap. */
  flightEase?: number
  /** Directional observer-wake sample, resolved once in the render loop. */
  observerWake: number
  observerSide: number
  observerUX: number
  observerUY: number
  observerNX: number
  observerNY: number
  /** Viewport pixel dimensions (for wrap-around). */
  W: number
  H: number
  /** Optional external wind acceleration, used by pool interactions. */
  windX?: number
  windY?: number
  /** Wall-clock step relative to the authored 180 Hz simulation cadence. */
  timeScale: number
}

/** Compute per-particle acceleration, integrate velocity + position,
 *  and apply wrap-around for non-butterfly pools.
 *
 *  Behaviour identical to the inlined body in the legacy render() loop.
 *  Wrap-around is intentionally gated on `p.src !== 'butterfly'` —
 *  butterfly wing targets can briefly leave the viewport on flap
 *  extension, and wrapping would teleport them across the screen and
 *  produce a phantom "ghost wing" (N9 fix). */
export function applyParticleForces(p: Particle, ctx: ForcesContext): void {
  const isTitle     = p.src === 'title'
  const isButterfly = p.src === 'butterfly'
  const windX = ctx.windX ?? 0
  const windY = ctx.windY ?? 0
  const flightEase = ctx.flightEase ?? (ctx.inFlight ? 1 : 0)

  let ax = 0, ay = 0
  if (ctx.hasAbsTarget) {
    const dx = ctx.atx - p.x
    const dy = ctx.aty - p.y
    // Per-source force profile:
    //   title     — crisp binding, ramps with bindCur, kicks at transition
    //   butterfly — very loose binding so the cloud reads as scattered
    //               points wandering on the envelope, not a solid shape
    let stiff: number, driftBlend: number, bScale: number
    if (isButterfly) {
      stiff = 0.022
      driftBlend = 0.20      // strong flow component → wandering haze
      bScale = 1
    } else {
      stiff = 0.05 + ctx.bindCur * 0.025 + flightEase * 0.065
      driftBlend = (1 - ctx.bindCur) * (1 - ctx.bindCur) * 0.4
      bScale = ctx.bindCur
    }
    ax = dx * stiff * bScale + ctx.fx * driftBlend
    ay = dy * stiff * bScale + ctx.fy * driftBlend
  } else {
    // noise pool (and title pool when no field yet): pure flow drift
    const hxF = (p.hx - p.x) * 0.0015
    const hyF = (p.hy - p.y) * 0.0015
    ax = ctx.fx * 0.5 + hxF + windX
    ay = ctx.fy * 0.5 + hyF + windY
  }

  // Observer wake: a moving pointer opens a narrow seam behind its
  // trajectory. Particles on opposite sides are displaced in opposite
  // normal directions, then their target spring closes the field again.
  // There is deliberately no circular attraction/repulsion lens.
  if (ctx.observerWake > 0.012) {
    const split = isTitle ? 0.72 : isButterfly ? 0.26 : 0.38
    ax +=
      ctx.observerNX * ctx.observerSide * ctx.observerWake * split +
      ctx.observerUX * ctx.observerWake * 0.11
    ay +=
      ctx.observerNY * ctx.observerSide * ctx.observerWake * split +
      ctx.observerUY * ctx.observerWake * 0.11
  }

  // damping. Butterfly stays loose; title tightens once converged.
  let damp: number
  if (isButterfly) damp = 0.90
  else if (isTitle && ctx.bindCur > 0.5) {
    const idleDamp = 0.92 - (ctx.bindCur - 0.5) * 0.2
    damp = idleDamp + (0.78 - idleDamp) * flightEase
  } else damp = 0.92
  // The original material was tuned on a 180 Hz presentation path. Apply
  // the same discrete response in fractional/full reference steps so a
  // 360 Hz panel gets twice as many smaller updates instead of making the
  // particles move twice as fast. A four-cohort field on a temporarily
  // half-rate 360 Hz path can legitimately accumulate about four reference
  // steps. Preserve that wall-clock time with bounded unit substeps rather
  // than truncating it and making the material slow down under load.
  let remaining = Math.max(0.25, Math.min(6, ctx.timeScale))
  while (remaining > 0.0001) {
    const step = Math.min(1, remaining)
    const dampStep = Math.pow(damp, step)
    const accelerationGain = damp === 1
      ? step
      : (1 - dampStep) / (1 - damp)
    p.vx = p.vx * dampStep + ax * accelerationGain
    p.vy = p.vy * dampStep + ay * accelerationGain
    p.x += p.vx * step
    p.y += p.vy * step
    remaining -= step
  }

  // Wrap-around: title & noise pools only. Butterfly particles must
  // NOT wrap — their wing targets can briefly leave the viewport when
  // body trajectory + flap extension push outward, and wrapping would
  // teleport the particle to the opposite edge where it then chases
  // its target back across the screen, producing a phantom "ghost
  // wing" flapping in sync with the real one. Letting them sit
  // offscreen for a frame or two is correct — the target pulls them
  // back naturally as the body orbits.
  if (p.src !== 'butterfly') {
    if (p.x < -30) p.x = ctx.W + 30
    if (p.x > ctx.W + 30) p.x = -30
    if (p.y < -30) p.y = ctx.H + 30
    if (p.y > ctx.H + 30) p.y = -30
  }
}
