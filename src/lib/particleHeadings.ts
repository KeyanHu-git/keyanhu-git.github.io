/**
 * Registry of "particle headings".
 *
 * Each section that wants to claim the particle cloud registers a target.
 * A single scroll-driven resolver picks the most-visible section and
 * pushes its field + bind value to the particle engine. The result is
 * that scrolling = the cloud transports from one distribution to the
 * next — generation literally as distribution transfer between words.
 */

import type { TargetField } from './textTargets'

export interface HeadingReg {
  id: string
  getRect: () => DOMRect | null
  getCenter: () => { x: number; y: number }
  getBind: () => number
  getField: () => TargetField | null
}

const regs = new Map<string, HeadingReg>()
const listeners = new Set<() => void>()

export const headings = {
  register(reg: HeadingReg) {
    regs.set(reg.id, reg)
    for (const l of listeners) l()
  },
  unregister(id: string) {
    regs.delete(id)
    for (const l of listeners) l()
  },
  list(): HeadingReg[] {
    return Array.from(regs.values())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  }
}

/**
 * Returns the heading that should own the cloud right now, plus a fade
 * factor in [0,1] that says how strongly it owns it.
 *
 * Strategy: score each section by its viewport overlap divided by its
 * own height, weighted by proximity of its centre to the viewport
 * centre. Whichever is highest wins; the score itself becomes the bind
 * multiplier so that mid-transition particles relax.
 */
export function pickActiveHeading(): {
  reg: HeadingReg | null
  weight: number
} {
  const vh = window.innerHeight
  const vCenter = vh / 2
  let best: HeadingReg | null = null
  let bestScore = 0

  for (const r of regs.values()) {
    const rect = r.getRect()
    if (!rect) continue
    const visTop = Math.max(0, rect.top)
    const visBot = Math.min(vh, rect.bottom)
    const overlap = Math.max(0, visBot - visTop)
    if (overlap < 60) continue
    const overlapRatio = overlap / Math.max(1, rect.height)
    const sectionCenter = rect.top + rect.height / 2
    const distToCenter = Math.abs(sectionCenter - vCenter)
    const centerWeight = Math.exp(-distToCenter / (vh * 0.6))
    const score = overlapRatio * centerWeight
    if (score > bestScore) {
      bestScore = score
      best = r
    }
  }

  return { reg: best, weight: Math.min(1, bestScore * 1.4) }
}
