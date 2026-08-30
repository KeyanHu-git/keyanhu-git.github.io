// Moved from particles.ts L37-L101 (SourceKind, Particle, ParticleStage, ParticleHandle)
//
// What's here: cross-module particle data types.
// What's NOT here: WebGL FBO/program types (see ../gpu/fbo.ts), pose/trajectory types (see ../motion/*).
// Add new pool-cross-cutting types here; pool-private types stay in their pool module.

import type { TargetField } from '../textTargets'
import type { DissolveDesign, EyeEntryDesign } from '../../flow/dissolveDesign'

/**
 * Pool / Source taxonomy.
 *
 *   • 'title'     — foreground glyph field; OT-paired transport on page
 *                   change. Crisp, bright, dense at the converged points.
 *   • 'butterfly' — full-page ambient wing field. Scattered low-density,
 *                   loose binding, faint alpha — reads as a *whisper* of
 *                   wings, not a defined shape. Slow flap projection
 *                   modulates horizontal extent.
 *   • 'noise'     — pure flow-field drift. Never converges; provides
 *                   background motion under everything.
 */
export type SourceKind = 'title' | 'butterfly' | 'noise'

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  /** Depth in the ambient field. Positive is farther from the camera. */
  depth: number
  hx: number
  hy: number
  src: SourceKind

  // --- intro-pool fields ---
  introX: number
  introY: number
  introDepth: number
  introDelay: number

  // --- title-pool fields ---
  /** Local target inside the *current* field (re-shuffled on identity change). */
  ltxFrom: number
  ltyFrom: number
  /** Local target inside the *next* field; meaningful when stage.nextField !== null. */
  ltxTo: number
  ltyTo: number
  /** Persistent ink deposited by the mouse's observer wake. */
  observerInk: number

  hueSeed: number
  size: number
  /** Per-particle start delay in [0, 0.35] — staggers the flow so the
   *  cloud arrives in a wave rather than a synchronous snap. */
  startDelay: number

  // --- stochastic ambient-light fields (noise pool only) ---
  ambientRngState: number
  ambientLightState: 0 | 1
  ambientLight: number
  ambientLightFrom: number
  ambientLightTo: number
  ambientTravel: number
  ambientLastX: number
  ambientLastY: number
  ambientTransitionStartDistance: number
  ambientTransitionEndDistance: number
  ambientNextTransitionDistance: number

  // --- butterfly-pool fields ---
  /** 0 = wing, 1 = spine (body), 2 = antenna, 3 = junction halo. */
  bKind: 0 | 1 | 2 | 3
  /** Wing / antenna: side ±1.   Spine: unused. */
  bSide: -1 | 1
  /** Wing:    radial fraction [0,1] root → tip.
   *  Spine:   longitudinal sV = bU·2-1 ∈ [-1,+1].
   *  Antenna: parameter [0,1] base → tip. */
  bU: number
  /** Wing:    chord position [-1,+1].
   *  Spine:   radial angle bV·π.
   *  Antenna: micro lateral offset (just enough to give a hair of body). */
  bV: number
  /** Wing only: 0 = forewing (front, triangular, sub-falcate apex),
   *             1 = hindwing (rear, rounded fan). Unused for other kinds. */
  bWing: 0 | 1
  /** Precompiled, immutable wing-pattern material. */
  bPatternColor: 0 | 1 | 2 | 3
  bPatternAlphaMul: number
  bPatternSizeMul: number
  /** Precompiled body-local butterfly geometry. */
  bLocalX: number
  bLocalY: number
  bLocalZ: number
  bRadial: number
  bLag: number
  bSag: number
  bBend: number
  bMotionPhase: number
  bFlutterAmp: number
}

export interface ParticleStage {
  cx: number
  cy: number
  /** Global attractor strength — stays at 1 during transitions; lower
   *  values are only used at site boot before the first field exists. */
  bind: number
  /** The field the particles are currently holding. */
  currentField: TargetField | null
  /** While in flight, the destination field; null when idle. */
  nextField: TargetField | null
  /** 0 = still on currentField; 1 = arrived on nextField. */
  transition: number
  /** First-screen entry progress: 0 = butterfly foreground, title behind; 1 = title surfaced. */
  entryProgress: number
  /** DEV studio override for the authored 04 -> 01 material language. */
  dissolveDesign: DissolveDesign
  /** DEV studio override for 03 -> 04. Null keeps the site's original route. */
  eyeEntryDesign: EyeEntryDesign | null
  /** Route-aware background material. Title and eye renderers never read it. */
  ambientSizeScale: number
  ambientLargeParticleRetention: number
  ambientTrailVisibility: number
}

export interface ParticleHandle {
  /** Push a partial stage update. `currentField`/`nextField` identity
   *  changes trigger local-target reshuffles. */
  setStage(s: Partial<ParticleStage>): void
  /** Prepare an immutable destination pairing outside the transition frame. */
  prepareTransition(field: TargetField): boolean
  /** Suspend / resume the RAF loop (e.g. when the tab is hidden). */
  setActive(active: boolean): void
  /** Clear accumulated feedback trails without rebuilding particle state. */
  resetHistory(): void
  dispose(): void
}
