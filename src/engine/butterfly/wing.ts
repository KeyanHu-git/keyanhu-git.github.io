// Moved from particles.ts (bKind===0 branch of butterflyTarget)
//
// What's here: forewing (sub-falcate triangle) + hindwing (rounded fan w/ scalloped trail) body-local geometry.
// What's NOT here: wing PATTERN (vein/dot/apex) which is render-time, not geometry-time. See ./pattern.ts.
// What's NOT here: flap phase integration — passed in via ButterflyContext.flapPhi.
//
// Add new wing morphology branches (e.g., a tailed swallowtail) by extending bWing values + dispatcher.

import type { Particle } from '../core/types'
import type { ButterflyContext } from './target'
import {
  FLAP_BASE, FLAP_AMP, PHI_LAG_MAX, SAG_AMP, FLUT_FREQ, FLUT_AMP,
  FW_SPAN, FW_CHORD, FW_ROOT_Z,
  HW_SPAN, HW_CHORD, HW_ROOT_Z,
  WING_RAKE
} from './constants'

export function evaluateWing(
  p: Particle, t: number, ctx: ButterflyContext,
  out: { x: number; y: number; z: number }
) {
  // Radial phase lag: tip lags root → compliant-membrane read.
  // Uses the integrated phase φ directly so the lag is in radians,
  // scaling automatically with whatever the current flap rate is.
  const lag = PHI_LAG_MAX * Math.pow(p.bU, 1.5)
  const phiLagged = ctx.flapPhi - lag
  const flapLagged = Math.sin(phiLagged)
  const θflap = FLAP_BASE + FLAP_AMP * flapLagged

  const dirX = p.bSide * Math.sin(θflap)
  const dirY = Math.cos(θflap)

  // Four-wing anatomy: each side has an independent forewing (bWing=0)
  // and hindwing (bWing=1) with its own root z offset, span, and chord
  // envelope. bV ∈ [-1,+1] is the per-wing chord coordinate.
  let span: number, chord: number, rootZ: number
  let lzOffset = 0
  let chordCoeff: number

  if (p.bWing === 0) {
    // ---- FOREWING: triangular, sub-falcate apex ----
    rootZ = FW_ROOT_Z
    span  = FW_SPAN
    // Triangular tent in bU: chord peaks at bU≈0.55, narrows toward
    // root (0) and tip (1) — produces a triangle, not an ellipse.
    const triTent = Math.max(0, 1 - Math.abs(p.bU - 0.55) * 1.10)
    chordCoeff = Math.pow(triTent, 0.85)
    // Sub-falcate apex: leading edge (bV<0) bulges FORWARD near tip.
    const leadFrac = Math.max(0, -p.bV)            // 0..1 on leading side
    const apexPush = leadFrac * Math.pow(p.bU, 3.5) * 0.18
    lzOffset = -apexPush                            // -z = forward
    // Hook indent: concave bite on trailing side just inboard of apex.
    const trailFrac = Math.max(0, p.bV)
    const hookIn = (p.bU > 0.72 && p.bU < 0.94 && trailFrac > 0.35)
      ? (1 - 0.45 * trailFrac * Math.sin((p.bU - 0.72) / 0.22 * Math.PI))
      : 1.0
    chordCoeff *= hookIn
    chord = FW_CHORD
  } else {
    // ---- HINDWING: rounded fan ----
    rootZ = HW_ROOT_Z
    span  = HW_SPAN
    // Rounded/gaussian envelope in bU.
    const g = Math.exp(-Math.pow((p.bU - 0.45) / 0.50, 2))
    chordCoeff = g * 1.10
    // Scalloped trailing margin: small periodic indents on outer bV>0.
    const margin = Math.max(0, p.bU - 0.30) / 0.70
    const trailFrac = Math.max(0, p.bV)
    const scallop = 1 - 0.55 * trailFrac * margin *
      Math.max(0, Math.sin(p.bU * Math.PI * 4.5))
    chordCoeff *= scallop
    // Optional small tail at outer-rear corner.
    if (p.bU > 0.82 && p.bU < 0.96 && trailFrac > 0.50 && trailFrac < 0.90) {
      lzOffset += 0.12 * (p.bU - 0.82) / 0.14 * trailFrac
    }
    chord = HW_CHORD
  }

  // Smooth root-to-tip taper (closes wing at root + tip but stays full mid).
  const taperUV = Math.pow(4 * p.bU * (1 - p.bU), 0.28)
  const envelope = chordCoeff * taperUV
  // Chord floor at small bU — keep a minimum chord (~1.5·SPINE_RAD)
  // near the wing root so it overlaps the junction halo. lerp from
  // MIN_ROOT_CHORD up to full envelope over bU ∈ [0, 0.08].
  const MIN_ROOT_CHORD = 0.009                              // ≈ 1.5 × SPINE_RAD bigger root
  const baseChord = chord * (0.18 + 0.82 * envelope) * 1.5
  const tRoot = Math.max(0, Math.min(1, p.bU / 0.08))
  const sRoot = tRoot * tRoot * (3 - 2 * tRoot)
  const chordEff = MIN_ROOT_CHORD + (baseChord - MIN_ROOT_CHORD) * sRoot

  // Lateral extent: very mild pinch of off-peak bVs near tip so the
  // silhouette closes at the corner without losing overall span.
  const outerMix = Math.max(0, p.bU - 0.75) / 0.25
  const lateralScale = 1 - outerMix * (1 - chordCoeff) * 0.22

  let lx = dirX * p.bU * span * lateralScale
  let ly = dirY * p.bU * span * lateralScale

  // Forward sweep: wing tip rakes slightly ahead of / behind root.
  // Convention: +z is the head direction (matches antenna code).
  // Forewing rakes toward the head (+z); hindwing rakes toward tail (-z).
  const rakeSign = p.bWing === 0 ? +1 : -1
  const rakeAmp = p.bWing === 0 ? WING_RAKE * 0.40 : WING_RAKE * 0.30
  const rake = rakeSign * rakeAmp * Math.pow(p.bU, 1.3)
  // Chord asymmetry: forewing chord lies on the HEAD-side half of its
  // root (+z direction), hindwing chord on the TAIL-side half (-z).
  const chordSpread = p.bWing === 0
    ? (p.bV + 1) * 0.5 * chordEff     // forewing: [0, +chord] (head side)
    : (p.bV - 1) * 0.5 * chordEff     // hindwing: [-chord, 0] (tail side)
  let lz = rootZ + rake + chordSpread + lzOffset

  // Trailing-edge sag — wing droops more toward its chord extremes
  // (high |bV|) and proportional to radial distance from root.
  const aV = Math.abs(p.bV)
  const sag = SAG_AMP * p.bU * p.bU * (aV * aV * (3 - 2 * aV))
  ly -= sag

  // Secondary flutter — higher-frequency small-amplitude ripple in
  // chord direction, per-particle phase via hueSeed → kills the
  // perfectly synchronised sheet look.
  lz += Math.sin(t * FLUT_FREQ + p.hueSeed * 7.3) * FLUT_AMP * p.bU

  out.x = lx
  out.y = ly
  out.z = lz
}
