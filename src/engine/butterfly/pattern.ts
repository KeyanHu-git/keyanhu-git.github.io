// Moved from particles.ts (wing pattern: veins, dot rows, apex highlights)
//
// What's here: render-time recolour of a wing particle based on (bU, bV, bWing).
//   Mutates the RGB triple + alpha multiplier + drawSize multiplier returned by reference.
// What's NOT here: pattern positioning (which wing it's on) — caller passes the particle.
// What's NOT here: target geometry (that's ./wing.ts) — pattern is independent of body pose.
//
// Add new pattern features (e.g., wing-vein flicker, eyespot bloom) by extending the function here
// and reading a per-particle phase from p.hueSeed for variation.

import type { Particle } from '../core/types'

const FORE_SLOPES = [-0.85, -0.55, -0.25, 0.05] as const
const HIND_SLOPES = [0.20, 0.50, 0.75, 0.95] as const
const APEX_PATCHES = [
  [0.88, 0.78, 0.05, 0],
  [0.92, 0.55, 0.04, 1],
  [0.84, 0.92, 0.04, 0],
] as const

/** Compile the immutable wing markings once when the particle is created. */
export function compileWingPattern(p: Particle) {
  const slopes = p.bWing === 0 ? FORE_SLOPES : HIND_SLOPES
  let minVeinDist = Number.POSITIVE_INFINITY
  for (let vi = 0; vi < 4; vi++) {
    const slope = slopes[vi]
    const distance = Math.abs(p.bV - slope * p.bU) / Math.sqrt(1 + slope * slope)
    if (distance < minVeinDist) minVeinDist = distance
  }
  const veinReach = 0.055 * Math.min(1, p.bU / 0.15)
  const onVein = p.bU > 0.05 && p.bU < 0.95 && minVeinDist < veinReach

  let color: Particle['bPatternColor'] = 0
  let alpha = 1
  let size = 1
  if (p.bU > 0.78) {
    color = 1
    alpha = 0.55
    if (p.bU > 0.835 && p.bU < 0.885) {
      const phase = Math.abs(p.bV) * 9
      if (Math.abs(phase - Math.floor(phase) - 0.5) < 0.22) {
        color = 2
        alpha = 3.2
        size *= 1.5
      }
    }
    if (p.bU > 0.915 && p.bU < 0.965) {
      const phase = Math.abs(p.bV) * 9 + 0.5
      if (Math.abs(phase - Math.floor(phase) - 0.5) < 0.22) {
        color = 2
        alpha = 3.2
        size *= 1.5
      }
    }
    if (p.bWing === 0 && p.bV > 0.40 && p.bU > 0.82) {
      for (let ai = 0; ai < APEX_PATCHES.length; ai++) {
        const patch = APEX_PATCHES[ai]
        const du = p.bU - patch[0]
        const dv = p.bV - patch[1]
        if (du * du + dv * dv < patch[2] * patch[2]) {
          color = patch[3] === 1 ? 2 : 3
          alpha = 1.5
          size *= 1.2
        }
      }
    }
  }
  if (onVein && alpha < 1.4) alpha *= 0.5
  p.bPatternColor = color
  p.bPatternAlphaMul = alpha
  p.bPatternSizeMul = size
}

export interface PatternDrawAttrs {
  r: number
  g: number
  b: number
  drawSize: number
  patternAlphaMul: number
}

/**
 * Apply Monarch wing pattern to a wing particle (call sites must filter
 * to bKind===0). Mutates drawAttrs in place:
 *   • Radial veins: 4 per wing (fore/hind), darken to rust + dim α.
 *   • Inner orange field (bU < 0.78): bright orange.
 *   • Crisp black border band (0.78..0.92): hard cliff, dark rust low α.
 *   • Two parallel cream dot rows on border (bU≈0.86 inner, bU≈0.94 outer).
 *   • Apex highlights: 3 cream/orange patches at high bU, low bV.
 */
export function applyWingPattern(
  p: Particle, drawAttrs: PatternDrawAttrs, palette: [number, number, number][]
) {
  const orange = palette[1]
  const color = p.bPatternColor
  if (color === 0) {
    drawAttrs.r = drawAttrs.r + (orange[0] - drawAttrs.r) * 0.40
    drawAttrs.g = drawAttrs.g + (orange[1] - drawAttrs.g) * 0.40
    drawAttrs.b = drawAttrs.b + (orange[2] - drawAttrs.b) * 0.40
  } else {
    const material = color === 1 ? palette[2] : color === 2 ? palette[6] : orange
    drawAttrs.r = material[0]
    drawAttrs.g = material[1]
    drawAttrs.b = material[2]
  }
  drawAttrs.patternAlphaMul *= p.bPatternAlphaMul
  drawAttrs.drawSize *= p.bPatternSizeMul
}
