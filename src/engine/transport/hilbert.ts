function clamp01(v: number): number {
  if (v <= 0) return 0
  if (v >= 1) return 1
  return v
}

function rotateQuadrant(size: number, x: number, y: number, rx: number, ry: number) {
  let nx = x
  let ny = y
  if (ry === 0) {
    if (rx === 1) {
      nx = size - 1 - nx
      ny = size - 1 - ny
    }
    const tmp = nx
    nx = ny
    ny = tmp
  }
  return { x: nx, y: ny }
}

/**
 * Hilbert rank for a point in the unit square. The rank preserves 2-D
 * locality much better than x+y projection, so it is a strong first pass
 * for visual OT without paying global assignment costs.
 */
export function hilbertIndexUnit(x: number, y: number, bits = 16): number {
  const grid = 1 << bits
  let ix = Math.min(grid - 1, Math.floor(clamp01(x) * grid))
  let iy = Math.min(grid - 1, Math.floor(clamp01(y) * grid))
  let rank = 0

  for (let scale = grid >> 1; scale > 0; scale >>= 1) {
    const rx = (ix & scale) > 0 ? 1 : 0
    const ry = (iy & scale) > 0 ? 1 : 0
    rank += scale * scale * ((3 * rx) ^ ry)
    const rotated = rotateQuadrant(grid, ix, iy, rx, ry)
    ix = rotated.x
    iy = rotated.y
  }

  return rank
}

export function normalizeX(x: number, width: number): number {
  return width <= 1 ? 0.5 : clamp01(x / width)
}

export function normalizeY(y: number, height: number): number {
  return height <= 1 ? 0.5 : clamp01(y / height)
}
