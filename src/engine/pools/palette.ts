// Moved from particles.ts L103-L116 (PALETTE + pickHue)
//
// What's here: shared palette + index pick.
// What's NOT here: render-time wing pattern recolour (../butterfly/pattern.ts).

export const PALETTE: [number, number, number][] = [
  [217, 119, 87],
  [231, 138, 96],
  [196,  98,  74],
  [218, 140, 138],
  [167, 139, 255],
  [142, 124, 224],
  [240, 234, 222],
]

export function pickHue(seed: number): [number, number, number] {
  const i = Math.min(PALETTE.length - 1, Math.floor(seed * PALETTE.length))
  return PALETTE[i]
}
