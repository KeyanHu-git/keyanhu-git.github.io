// Moved from particles.ts (WING_RAKE, FW_*, HW_*, SPINE_*, ANT_*, SCATTER_AMP, DEPTH_K,
//                          FLAP_BASE, FLAP_AMP, PHI_LAG_MAX, SAG_AMP, FLUT_FREQ, FLUT_AMP)
//
// What's here: pure-geometry constants for wing / spine / antenna.
//   Re-exports FOREWING_ROOT_Z, HINDWING_ROOT_Z from ../core/coord.ts (single source of head-tail axis truth).
// What's NOT here: motion constants (../motion/flap.ts) or trajectory amplitudes (../motion/trajectory.ts).

import { FOREWING_ROOT_Z, HINDWING_ROOT_Z } from '../core/coord'

// Flap centred on *fully open* (π/2 = horizontal) with moderate
// amplitude — wings oscillate through the open position rather than
// sweeping near-vertically up and down (which reads as bird-wing).
export const FLAP_BASE      = Math.PI * 0.50
export const FLAP_AMP       = Math.PI * 0.32
// Wing-softness knobs (Agent B) — drastically reduced. Butterfly
// wings are STIFF (wing-vein supported). Tiny residuals only.
export const PHI_LAG_MAX    = 0.10           // ~5° tip lag — just a hint
export const SAG_AMP        = 0.010          // barely-there trailing droop
export const FLUT_FREQ      = 4.2
export const FLUT_AMP       = 0              // disabled — flutter reads as cloth

export const SCATTER_AMP = 6                 // tighter clustering for orange-field density
export const DEPTH_K     = 0.55
// Wing aspect ratio span:chord ≈ 2.7:1 (canonical butterfly).
export const WING_RAKE   = 0.08
// Four-wing anatomy: fore- and hindwings have independent particle pools
// with their own roots, spans, and chords.
// Forewing: larger, triangular, sub-falcate apex; root forward on thorax.
// Hindwing: smaller, rounded fan; root rear on thorax; partial overlap
// with forewing inner-trailing region.
export const FW_SPAN     = 0.72
export const FW_CHORD    = 0.38
export const FW_ROOT_Z   = FOREWING_ROOT_Z
export const HW_SPAN     = 0.61
export const HW_CHORD    = 0.32
export const HW_ROOT_Z   = HINDWING_ROOT_Z
// Monarch body geometry: total length ≈ 0.28 × wingspan.
export const SPINE_HALF  = 0.077                 // ≈ 0.28 × WING_SPAN / 2
export const SPINE_RAD   = 0.013                 // peak thorax radius
export const SPINE_WIGGLE = 0.006                // organic-body breathing amplitude

// Junction halo — soft thorax fuzz bridging body and wing roots.
// Two gaussian z-clusters centred at FW/HW roots, radial spray from
// thorax surface outward to JUNCTION_RAD_MAX with inner-density bias.
export const JUNCTION_N         = 88
export const JUNCTION_SIGMA_Z   = 0.026
export const JUNCTION_RAD_MAX   = 0.030

// Antennae — short, soft, elegant.
export const ANT_LEN       = 0.090               // ≈ 0.58 × body length
export const ANT_SIDE      = 0.075               // V-spread ≈ ±35° from body midline
export const ANT_UP        = 0.022               // slight upward arc (held forward)
export const ANT_DROOP     = 0.000               // no gravity droop — Monarch holds them forward
export const ANT_INERTIA_X = 0.100               // body yaw → strong lateral sway
export const ANT_INERTIA_Y = 0.060               // body pitch → vertical sway
