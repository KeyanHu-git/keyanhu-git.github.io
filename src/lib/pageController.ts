/**
 * Page controller — single tiny event bus + state for the page flow.
 *
 * Components subscribe to the controller; whoever wants to read the
 * current page id calls `getPage()`; whoever wants to switch calls
 * `goTo(id)`. The controller also exposes a `transitionProgress`
 * 0→1 that React can pull at any frame to animate things alongside
 * the particle field.
 *
 * Transition phases:
 *   • idle      — no transition in flight; bind = 1
 *   • release   — bind has been forced to 0; particles drift away from
 *                 their old word; lasts `RELEASE_MS` (modulated by
 *                 scroll speed)
 *   • settling  — new field committed; bind ramps 0 → 1
 */

import { PAGES, nextPageId, type PageDef, type PageId } from './pages'

type Phase = 'idle' | 'release' | 'settling'

interface State {
  currentId: PageId
  pendingId: PageId | null
  phase: Phase
  /** 0 → 1 progress through the current phase */
  phaseProgress: number
  /** 1 = normal, >1 = sped up by fast scroll */
  speedMultiplier: number
}

type Listener = (s: State) => void

const RELEASE_MS_BASE = 380
const SETTLE_MS_BASE = 520

let raf = 0
let phaseT0 = 0

const state: State = {
  currentId: PAGES[0].id,
  pendingId: null,
  phase: 'idle',
  phaseProgress: 0,
  speedMultiplier: 1
}

const listeners = new Set<Listener>()
function emit() { for (const l of listeners) l(state) }

function tick() {
  const now = performance.now()

  if (state.phase === 'release') {
    const dur = RELEASE_MS_BASE / Math.max(1, state.speedMultiplier)
    state.phaseProgress = Math.min(1, (now - phaseT0) / dur)
    if (state.phaseProgress >= 1) {
      // commit the switch
      if (state.pendingId) state.currentId = state.pendingId
      state.pendingId = null
      state.phase = 'settling'
      state.phaseProgress = 0
      phaseT0 = now
    }
  } else if (state.phase === 'settling') {
    const dur = SETTLE_MS_BASE / Math.max(1, state.speedMultiplier)
    state.phaseProgress = Math.min(1, (now - phaseT0) / dur)
    if (state.phaseProgress >= 1) {
      state.phase = 'idle'
      state.phaseProgress = 1
      state.speedMultiplier = 1
    }
  }

  emit()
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
  getState(): Readonly<State> { return state },
  subscribe(l: Listener) {
    listeners.add(l)
    l(state)
    return () => listeners.delete(l)
  },
  goTo(id: PageId, opts: { speed?: number } = {}) {
    if (state.phase !== 'idle' || id === state.currentId) return
    state.pendingId = id
    state.phase = 'release'
    state.phaseProgress = 0
    state.speedMultiplier = Math.max(0.6, Math.min(3, opts.speed ?? 1))
    phaseT0 = performance.now()
    emit()
  },
  next(opts?: { speed?: number }) {
    if (state.phase !== 'idle') return
    pageController.goTo(nextPageId(state.currentId, 1), opts)
  },
  prev(opts?: { speed?: number }) {
    if (state.phase !== 'idle') return
    pageController.goTo(nextPageId(state.currentId, -1), opts)
  },
  /** Helper used by PageStage to know what to render in the HTML overlay.
   *  During the release phase we show the OUTGOING page text (fading);
   *  during settling we show the INCOMING page text (fading in). */
  getDisplayedPage(): PageDef {
    const id = state.phase === 'release' && state.pendingId
      ? state.currentId        // still the outgoing one
      : state.currentId
    return PAGES.find((p) => p.id === id)!
  }
}

export type { State as PageState }
