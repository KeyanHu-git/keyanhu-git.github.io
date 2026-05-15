// Moved from particles.ts L22-L23, L352-L367 (COUNT, STRIDE, pool fractions, sub-pool sizes)
//
// What's here: global engine sizing knobs (particle count, vertex stride, pool ratios).
// What's NOT here: butterfly geometry constants (see ../butterfly/constants.ts),
//                  motion / flap constants (see ../motion/flap.ts).
// Add new GLOBAL scalars here. Add pool-local scalars in the pool's own module.

export const COUNT = 10400
export const STRIDE = 7   // x, y, size, r, g, b, a — interleaved

// ===== Pool ratios =====
//
// Per spec: foreground (title) / animation (butterfly) / noise.
// Butterfly is intentionally *low* density — covers the full page as a
// soft scattered cloud, not a packed shape. Noise pool drifts under
// everything for ambient life. (SmallText pool — TOC + subtitle/meta/
// links — will carve out of the foreground share in a later pass.)
export const TITLE_FRAC     = 0.55
export const BUTTERFLY_FRAC = 0.30
