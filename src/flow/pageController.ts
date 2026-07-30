/**
 * Page controller — single state machine for the whole site.
 *
 * Two phases only:
 *   • idle           — currentId is the visible page; bind = 1
 *   • transitioning  — particles flow from currentId's distribution
 *                      to toId's distribution; progress runs 0 → 1.
 *
 * There is no release / settle split any more. Particles do not
 * disperse and re-converge — each one carries an old target and a
 * new target and linearly interpolates between them, with a small
 * per-particle stagger so the cloud arrives as a wave, not a snap.
 * The engine handles the lerp; this controller just emits progress.
 *
 * Phase duration scales inversely with speedMultiplier — a fast
 * wheel flick produces a snappier flow than a slow drag.
 */

import { PAGES, nextPageId, type PageId } from '../content/pages'
import { tinyStore } from './tinyStore'

type Phase = 'idle' | 'transitioning'

export interface PageState {
  currentId: PageId
  toId: PageId | null
  phase: Phase
  /** 0 → 1 progress through the transition; 1 = arrived */
  progress: number
  /** Clamped to [0.7, 2.6]; >1 speeds up phase durations. */
  speedMultiplier: number
}

const TRANSITION_MS_BASE = 1320
const PORTRAIT_TRANSITION_MS = 2380
const COMMIT_HOLD_MS = 720

const store = tinyStore<PageState>({
  currentId: PAGES[0].id,
  toId: null,
  phase: 'idle',
  progress: 0,
  speedMultiplier: 1
})

let raf = 0
let phaseT0 = 0
// A nav requested while a transition is in flight is not dropped — we
// remember the latest target and start it the moment we land. Without
// this, two quick TOC clicks looked like "the page didn't change".
let queuedId: PageId | null = null
let queuedSpeed = 1

function commit(next: Partial<PageState>) {
  store.setState({ ...store.getState(), ...next })
}

function tick() {
  const s = store.getState()
  if (s.phase === 'transitioning') {
    const baseDuration = s.toId === 'about'
      ? PORTRAIT_TRANSITION_MS
      : TRANSITION_MS_BASE
    const effectiveSpeed = s.toId === 'about'
      ? Math.min(1.35, Math.max(1, s.speedMultiplier))
      : Math.max(1, s.speedMultiplier)
    const dur = baseDuration / effectiveSpeed
    const elapsed = performance.now() - phaseT0
    const progress = Math.min(1, elapsed / dur)
    if (elapsed >= dur + COMMIT_HOLD_MS) {
      // commit the arrival — toId is now the current page
      const arrivedId = s.toId ?? s.currentId
      commit({
        currentId: arrivedId,
        toId: null,
        phase: 'idle',
        progress: 0,
        speedMultiplier: 1
      })
      // drain a queued nav (the last one requested mid-flight)
      const next = queuedId
      const speed = queuedSpeed
      queuedId = null
      if (next && next !== arrivedId) pageController.goTo(next, { speed })
    } else {
      commit({ progress })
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
  store,
  getState: store.getState,
  subscribe: store.subscribe,

  goTo(id: PageId, opts: { speed?: number } = {}): boolean {
    const s = store.getState()
    if (id === s.currentId && s.phase === 'idle') return false
    if (s.phase !== 'idle') {
      // queue the latest intent instead of dropping the click
      queuedId = id
      queuedSpeed = Math.max(0.7, Math.min(2.6, opts.speed ?? 1))
      return true
    }
    phaseT0 = performance.now()
    commit({
      toId: id,
      phase: 'transitioning',
      progress: 0,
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
