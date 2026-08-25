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
import { tinyStore, type Listener } from './tinyStore'
import { WIND_ENTRY_TOTAL_MS, WIND_EYE_START } from './finalSceneTiming'

type Phase = 'idle' | 'transitioning'

export interface PageState {
  currentId: PageId
  toId: PageId | null
  phase: Phase
  /** 0 → 1 progress through the transition; 1 = arrived */
  progress: number
  /** Clamped to [0.7, 2.6]; >1 speeds up phase durations. */
  speedMultiplier: number
  /** Monotonic authored-session id, incremented synchronously when page 04 is requested. */
  eyeSessionId: number
}

const TRANSITION_MS_BASE = 1320
export const LOOP_TRANSITION_MS = 3000
const COMMIT_HOLD_MS = 720

/** Authored 04 -> 01 eye timing.
 *
 * This used to be two easing segments joined at 50% eye progress. The first
 * segment arrived with non-zero velocity while the second started at rest, so
 * the eye visibly stopped for a frame band before scattering again. A single
 * continuous curve keeps the same midpoint and almost the same duration while
 * removing that hidden brake. */
export function loopEyeExitProgress(routeProgress: number): number {
  const progress = Math.max(0, Math.min(1, routeProgress))
  return smoothstep01(progress / 0.68)
}

function smoothstep01(value: number): number {
  const x = Math.max(0, Math.min(1, value))
  return x * x * (3 - 2 * x)
}

function smootherStep01(value: number): number {
  const x = Math.max(0, Math.min(1, value))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

const initialState: PageState = {
  currentId: PAGES[0].id,
  toId: null,
  phase: 'idle',
  progress: 0,
  speedMultiplier: 1,
  eyeSessionId: 0,
}
const store = tinyStore<PageState>(initialState)
let state = initialState
const frameListeners = new Set<Listener<PageState>>()
const UI_PUBLISH_MS = 1000 / 60
let lastUiPublishAt = Number.NEGATIVE_INFINITY

let raf = 0
let phaseT0 = 0
// A nav requested while a transition is in flight is not dropped — we
// remember the latest target and start it the moment we land. Without
// this, two quick TOC clicks looked like "the page didn't change".
let queuedId: PageId | null = null
let queuedSpeed = 1
let labMode = false
let visibilityInstalled = false
let hiddenAt = Number.NaN

function commit(next: Partial<PageState>, forceUi = false) {
  state = { ...state, ...next }
  for (const listener of frameListeners) listener(state)
  const now = performance.now()
  if (forceUi || now - lastUiPublishAt >= UI_PUBLISH_MS) {
    store.setState(state)
    lastUiPublishAt = now
  }
}

function tick() {
  if (labMode) {
    // Transition Lab owns its deterministic playback clock. Keeping a second
    // empty RAF alive at 240–360 Hz only perturbs the measurement.
    raf = 0
    return
  }
  const s = state
  if (s.phase === 'transitioning') {
    const isLoopTransition = s.currentId === 'about' && s.toId === 'home'
    const isEyeEntryTransition =
      s.currentId === 'earth-observation' && s.toId === 'about'
    const authoredRoute = isLoopTransition || isEyeEntryTransition
    const routeDuration = isLoopTransition
      ? LOOP_TRANSITION_MS
      : isEyeEntryTransition
        ? WIND_ENTRY_TOTAL_MS
        : TRANSITION_MS_BASE
    // The two eye routes are authored motion. A fast wheel or swipe may
    // request them, but must not compress their internal material timing.
    const dur = routeDuration / (authoredRoute ? 1 : Math.max(1, s.speedMultiplier))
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
      }, true)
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

function handleVisibilityChange() {
  const now = performance.now()
  if (document.hidden) {
    if (!Number.isFinite(hiddenAt)) hiddenAt = now
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    return
  }

  if (Number.isFinite(hiddenAt)) {
    if (state.phase === 'transitioning') {
      // Freeze authored time while hidden. If a transition was requested
      // after the tab was already hidden, only remove time since that request.
      phaseT0 += now - Math.max(hiddenAt, phaseT0)
    }
    hiddenAt = Number.NaN
  }
  if (!labMode && !raf) raf = requestAnimationFrame(tick)
}

export const pageController = {
  init() {
    if (!visibilityInstalled) {
      document.addEventListener('visibilitychange', handleVisibilityChange)
      visibilityInstalled = true
    }
    if (document.hidden) {
      if (!Number.isFinite(hiddenAt)) hiddenAt = performance.now()
    } else if (!raf && !labMode) {
      phaseT0 = performance.now()
      raf = requestAnimationFrame(tick)
    }
  },
  dispose() {
    if (raf) { cancelAnimationFrame(raf); raf = 0 }
    if (visibilityInstalled) {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      visibilityInstalled = false
    }
    hiddenAt = Number.NaN
  },
  store,
  // Renderers receive every authored frame without forcing the React tree to
  // reconcile at 240/360 Hz. DOM chrome reads the public store at 60 Hz.
  getState: () => state,
  subscribe(listener: Listener<PageState>) {
    frameListeners.add(listener)
    listener(state)
    return () => { frameListeners.delete(listener) }
  },

  getEyeFrameProgress() {
    const s = state
    if (s.currentId === 'earth-observation' && s.toId === 'about') {
      return {
        entranceProgress: Math.max(0, Math.min(1, (s.progress - WIND_EYE_START) / (1 - WIND_EYE_START))),
        exitProgress: 0,
        sceneOpacity: smootherStep01((s.progress - WIND_EYE_START) / 0.055),
      }
    }
    if (s.currentId === 'about') {
      return {
        entranceProgress: 1,
        exitProgress: s.toId ? loopEyeExitProgress(s.progress) : 0,
        sceneOpacity: 1,
      }
    }
    return { entranceProgress: undefined, exitProgress: 0, sceneOpacity: 0 }
  },

  /** DEV-only manual transport used by the 04 -> 01 transition studio. */
  setLabTransition(progress: number) {
    if (!import.meta.env.DEV) return
    labMode = true
    queuedId = null
    commit({
      currentId: 'about',
      toId: 'home',
      phase: 'transitioning',
      progress: Math.max(0, Math.min(1, progress)),
      speedMultiplier: 1,
    })
  },

  /** DEV-only manual transport used by the 03 -> 04 transition studio. */
  setLabEyeEntrance(progress: number) {
    if (!import.meta.env.DEV) return
    labMode = true
    queuedId = null
    commit({
      currentId: 'earth-observation',
      toId: 'about',
      phase: 'transitioning',
      progress: Math.max(0, Math.min(1, progress)),
      speedMultiplier: 1,
    }, progress === 0 || progress === 1)
  },

  /**
   * DEV-only source-page reset point for transition measurements.
   *
   * A replay must briefly return to an idle source page so the particle
   * engine can commit its From field and compile the next transport plan in
   * its worker. Rewinding only the progress scalar leaves the previous
   * nextField identity installed, which makes later benchmark runs measure a
   * different route setup from the first one. This does not restore every
   * particle's dynamic state; Transition Lab therefore reports timing-only
   * repeated live runs, not deterministic visual equivalence.
   */
  setLabIdle(currentId: Extract<PageId, 'earth-observation' | 'about'>) {
    if (!import.meta.env.DEV) return
    labMode = true
    queuedId = null
    commit({
      currentId,
      toId: null,
      phase: 'idle',
      progress: 0,
      speedMultiplier: 1,
    }, true)
  },

  releaseLab() {
    if (!import.meta.env.DEV) return
    labMode = false
    queuedId = null
    commit({
      currentId: 'home',
      toId: null,
      phase: 'idle',
      progress: 0,
      speedMultiplier: 1,
    }, true)
    pageController.init()
  },

  goTo(id: PageId, opts: { speed?: number } = {}): boolean {
    const s = state
    if (id === s.currentId && s.phase === 'idle') return false
    if (s.phase !== 'idle') {
      // Repeated clicks on the active/pending chapter are idempotent. More
      // importantly, the authored 04 -> 01 blink owns its whole gesture:
      // queuing a TOC click during the eyelid closure used to fire a second
      // transition immediately after Home landed, which looked like two
      // animations fighting. Let the eye finish, then accept fresh input.
      if (id === s.currentId || id === s.toId) return false
      if (s.currentId === 'about' && s.toId === 'home') return false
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
      eyeSessionId: id === 'about' ? s.eyeSessionId + 1 : s.eyeSessionId,
      speedMultiplier: Math.max(0.7, Math.min(2.6, opts.speed ?? 1))
    }, true)
    return true
  },

  next(opts?: { speed?: number }): boolean {
    if (state.phase !== 'idle') return false
    return pageController.goTo(nextPageId(state.currentId, 1), opts)
  },
  prev(opts?: { speed?: number }): boolean {
    if (state.phase !== 'idle') return false
    return pageController.goTo(nextPageId(state.currentId, -1), opts)
  }
}
