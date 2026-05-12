/**
 * Page controller — owns the single page state machine for the whole
 * site. Components subscribe through the embedded `tinyStore` to get
 * React-friendly updates; whoever wants to switch pages calls one of
 * `goTo / next / prev`.
 *
 * Transition phases:
 *   • idle      — no transition in flight; bind = 1
 *   • release   — bind ramps 1 → 0 over RELEASE_MS, particles drift
 *                 away from the outgoing word
 *   • settling  — incoming field committed; bind ramps 0 → 1 over
 *                 SETTLE_MS, particles converge to the new word
 *
 * Phase durations are divided by `speedMultiplier`, set on each goTo
 * (a fast wheel flick yields a snappier transition than a slow drag).
 */

import { PAGES, nextPageId, type PageId } from '../content/pages'
import { tinyStore } from './tinyStore'

type Phase = 'idle' | 'release' | 'settling'

export interface PageState {
  currentId: PageId
  pendingId: PageId | null
  phase: Phase
  /** 0 → 1 progress through the current phase */
  phaseProgress: number
  /** Clamped to [0.7, 2.6]; >1 speeds up phase durations. */
  speedMultiplier: number
}

const RELEASE_MS_BASE = 380
const SETTLE_MS_BASE = 520

const store = tinyStore<PageState>({
  currentId: PAGES[0].id,
  pendingId: null,
  phase: 'idle',
  phaseProgress: 0,
  speedMultiplier: 1
})

let raf = 0
let phaseT0 = 0

function commit(next: Partial<PageState>) {
  store.setState({ ...store.getState(), ...next })
}

function tick() {
  const now = performance.now()
  const s = store.getState()

  if (s.phase === 'release') {
    const dur = RELEASE_MS_BASE / Math.max(1, s.speedMultiplier)
    const progress = Math.min(1, (now - phaseT0) / dur)
    if (progress >= 1) {
      // commit the switch
      phaseT0 = now
      commit({
        currentId: s.pendingId ?? s.currentId,
        pendingId: null,
        phase: 'settling',
        phaseProgress: 0
      })
    } else {
      commit({ phaseProgress: progress })
    }
  } else if (s.phase === 'settling') {
    const dur = SETTLE_MS_BASE / Math.max(1, s.speedMultiplier)
    const progress = Math.min(1, (now - phaseT0) / dur)
    if (progress >= 1) {
      commit({
        phase: 'idle',
        phaseProgress: 1,
        speedMultiplier: 1
      })
    } else {
      commit({ phaseProgress: progress })
    }
  }

  raf = requestAnimationFrame(tick)
}

export const pageController = {
  init() {
    if (!raf) {
      phaseT0 = performance.now()
      raf = requestAnimationFrame(tick)
    }
  },
  dispose() {
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
  },
  /** Underlying store — components consume via useStore(pageController.store). */
  store,
  getState: store.getState,
  subscribe: store.subscribe,
  goTo(id: PageId, opts: { speed?: number } = {}): boolean {
    const s = store.getState()
    if (s.phase !== 'idle' || id === s.currentId) return false
    phaseT0 = performance.now()
    commit({
      pendingId: id,
      phase: 'release',
      phaseProgress: 0,
      // single source of truth for the speed clamp
      speedMultiplier: Math.max(0.7, Math.min(2.6, opts.speed ?? 1))
    })
    return true
  },
  next(opts?: { speed?: number }): boolean {
    if (store.getState().phase !== 'idle') return false
    return pageController.goTo(nextPageId(store.getState().currentId, 1), opts)
  },
  prev(opts?: { speed?: number }): boolean {
    if (store.getState().phase !== 'idle') return false
    return pageController.goTo(nextPageId(store.getState().currentId, -1), opts)
  }
}
