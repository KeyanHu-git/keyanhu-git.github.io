// Body-local axis convention shared by every butterfly geometry module.
//
// What's here: the authoritative head-tail-z constants.
// What's NOT here: wing/spine/antenna geometry — they import from here.
// If you ever feel like flipping the sign of HEAD direction, DON'T —
// fix the projection or rake instead. See historical note in
// FOREWING_ROOT_Z doc below.

/**
 * Body-local axes — fixed convention used by ALL butterfly geometry.
 *   +x = right  (lateral wing direction)
 *   +y = up     (out of wing-flap plane when wings are open)
 *   +z = forward / head / antenna direction
 *
 * Forewing root sits at +z (head side); hindwing root at -z (tail side).
 * Antenna lz extends in +z direction.
 *
 * Historical bug: a prior version had a wing branch comment saying
 * "-z = forward", which contradicted the antenna convention and
 * produced reversed head-tail rendering. The explicit naming below
 * makes the convention impossible to flip silently.
 */
export const FOREWING_ROOT_Z: number = +0.020
export const HINDWING_ROOT_Z: number = -0.018
