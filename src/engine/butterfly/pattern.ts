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
  const dark = palette[2]              // darkest rust [196,98,74]
  const oran = palette[1]              // bright orange
  const cream = palette[6]
  const FORE_SLOPES = [-0.85, -0.55, -0.25, 0.05]
  const HIND_SLOPES = [ 0.20,  0.50,  0.75, 0.95 ]
  const slopes = p.bWing === 0 ? FORE_SLOPES : HIND_SLOPES
  // Distance from particle (bU, bV) to nearest vein line through origin
  // with slope = dBV/dBU. Line: bV - slope*bU = 0 → distance =
  //   |bV - slope*bU| / sqrt(1+slope^2).
  let minVeinDist = 1e9
  for (let vi = 0; vi < 4; vi++) {
    const s = slopes[vi]
    const d = Math.abs(p.bV - s * p.bU) / Math.sqrt(1 + s * s)
    if (d < minVeinDist) minVeinDist = d
  }
  // Taper vein influence so we don't get a black blob at the root.
  const veinReach = 0.055 * Math.min(1, p.bU / 0.15)
  const onVein = p.bU > 0.05 && p.bU < 0.95 && minVeinDist < veinReach

  if (p.bU > 0.78) {
    // Crisp black border zone — dim rust so it reads as dark band,
    // not as missing wing. Lower than orange field but visible.
    drawAttrs.patternAlphaMul *= 0.55
    drawAttrs.r = dark[0]; drawAttrs.g = dark[1]; drawAttrs.b = dark[2]

    // Inner dot row at bU ≈ 0.86 (cells in |bV|, phase 0)
    if (p.bU > 0.835 && p.bU < 0.885) {
      const cells = 9
      const aV = Math.abs(p.bV)
      const phase = aV * cells
      const cellPhase = phase - Math.floor(phase)
      if (Math.abs(cellPhase - 0.5) < 0.22) {
        drawAttrs.r = cream[0]; drawAttrs.g = cream[1]; drawAttrs.b = cream[2]
        drawAttrs.patternAlphaMul = 3.2
        drawAttrs.drawSize *= 1.5
      }
    }
    // Outer dot row at bU ≈ 0.94 (cells offset by half-phase)
    if (p.bU > 0.915 && p.bU < 0.965) {
      const cells = 9
      const aV = Math.abs(p.bV)
      const phase = aV * cells + 0.5
      const cellPhase = phase - Math.floor(phase)
      if (Math.abs(cellPhase - 0.5) < 0.22) {
        drawAttrs.r = cream[0]; drawAttrs.g = cream[1]; drawAttrs.b = cream[2]
        drawAttrs.patternAlphaMul = 3.2
        drawAttrs.drawSize *= 1.5
      }
    }

    // Apex highlight patches — forewing only, high bU + OUTER side
    // (chord swap: outer chord edge is now bV ≈ +1).
    if (p.bWing === 0 && p.bV > 0.40 && p.bU > 0.82) {
      // 3 centres in (bU, bV) parameter space inside black apex.
      const APEX_PATCHES: [number, number, number, number][] = [
        [0.88, 0.78, 0.05, 0],  // bU, bV, radius, colourIdx (0=oran,1=cream)
        [0.92, 0.55, 0.04, 1],
        [0.84, 0.92, 0.04, 0],
      ]
      for (let ai = 0; ai < APEX_PATCHES.length; ai++) {
        const ap = APEX_PATCHES[ai]
        const du = p.bU - ap[0]
        const dv = p.bV - ap[1]
        if (du * du + dv * dv < ap[2] * ap[2]) {
          const c = ap[3] === 1 ? cream : oran
          drawAttrs.r = c[0]; drawAttrs.g = c[1]; drawAttrs.b = c[2]
          drawAttrs.patternAlphaMul = 1.5
          drawAttrs.drawSize *= 1.2
        }
      }
    }
  } else {
    // Inner orange field — saturate toward bright orange (palette[1]).
    drawAttrs.r = drawAttrs.r + (oran[0] - drawAttrs.r) * 0.40
    drawAttrs.g = drawAttrs.g + (oran[1] - drawAttrs.g) * 0.40
    drawAttrs.b = drawAttrs.b + (oran[2] - drawAttrs.b) * 0.40
  }

  // Veins read as ABSENCE of orange under additive blending.
  // Drop alpha hard so the bg shows through as a dark streak.
  // Skip cream dots / apex highlights (patternAlphaMul >= 1.4).
  if (onVein && drawAttrs.patternAlphaMul < 1.4) {
    drawAttrs.patternAlphaMul *= 0.50
  }
}
