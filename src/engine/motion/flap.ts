// Moved from particles.ts L576-L655 (FLAP_CENTRE_HZ, FLAP_JITTER, FLAP_GATE_MIN, smoothNoise1D, flapState, updateFlapPhase)
//
// What's here: stochastic phase-integrated flap signal + 1-D smooth noise helper.
// What's NOT here: wing geometry that consumes flapPhase (../butterfly/wing.ts).
//                  Per-cycle wing-flap angle constants (FLAP_BASE, FLAP_AMP, PHI_LAG_MAX) — those
//                  are wing-geometry knobs, kept with butterfly constants.
//
// Add new flap modes here (e.g., burst-flutter on threat). Keep flapState scoped to this module —
// pass it to consumers explicitly rather than via global.

import type { DebugFreezeCfg } from '../debug/freeze'

// --- Flap signal (stochastic, phase-integrated) ---
// Instead of sin(t·ω) at fixed ω we integrate φ' = ω(t)·g(t)·dt where
// ω(t) ~ centre·(1 + A·n_ω(t))   smooth-noise jitter on rate
// g(t) ~ gMin + (1-gMin)·smoothstep(n_gate(t))   burst/glide gate
// Then flapPhase = sin(φ). This gives a flap that is never strictly
// periodic, has a bounded peak rate, glides slow but never stops.
export const FLAP_CENTRE_HZ = 0.85           // ω₀/2π — calm baseline
export const FLAP_JITTER    = 0.40           // A — ω varies in [(1-A), (1+A)] · ω₀
export const FLAP_GATE_MIN  = 0.20           // gMin — glide floor

// 1-D smooth pseudo-noise via sin sum — cheap, seeded by phase offset.
// Returns roughly bounded in [-1, +1] (worst-case ±2 but extremely rare).
export const smoothNoise1D = (t: number, seed: number) =>
  (Math.sin(t * 1.00 + seed * 1.7) +
   Math.sin(t * 1.73 + seed * 4.1) * 0.6 +
   Math.sin(t * 0.41 + seed * 7.3) * 0.4) / 2

export interface FlapState {
  phi: number
  tLast: number
}

export const flapState: FlapState = { phi: 0, tLast: -1 }

export function updateFlapPhase(t: number, debugFreeze: DebugFreezeCfg | null) {
  if (debugFreeze) { flapState.phi = debugFreeze.flap; flapState.tLast = t; return }
  const dt = flapState.tLast < 0 ? 0 : Math.min(1 / 30, t - flapState.tLast)
  flapState.tLast = t
  const jitter = 1 + FLAP_JITTER * smoothNoise1D(t * 0.35, 0)
  const gateRaw = smoothNoise1D(t * 0.12, 1)
  // smoothstep(0.3, 0.7, x) — turns [-2,+2] → 0..1 around the mid range
  const g = Math.max(0, Math.min(1, (gateRaw + 0.5) / 1.0))
  const gateFactor = FLAP_GATE_MIN + (1 - FLAP_GATE_MIN) * g * g * (3 - 2 * g)
  const omega = 2 * Math.PI * FLAP_CENTRE_HZ * jitter * gateFactor
  flapState.phi += dt * Math.max(0, omega)
  // wrap to avoid float drift over very long sessions
  if (flapState.phi > 1e6) flapState.phi -= 1e6
}
