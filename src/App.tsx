import { useEffect, useRef, useState } from 'react'
import BackgroundScene from './components/BackgroundScene'
import FinalEyeScene, { preloadFinalEyeScene } from './components/FinalEyeScene'
import PageStage from './components/PageStage'
import TOC from './components/TOC'
import { experienceController } from './flow/experienceController'
import { installPageClick, installPageSwipe, installPageWheel } from './flow/input'
import { loopEyeExitProgress, pageController } from './flow/pageController'
import { useStore } from './flow/useStore'
import styles from './App.module.css'
import { WIND_EYE_START } from './flow/finalSceneTiming'

const RESEARCH_TITLE_Y_RATIO = 0.2
const RESEARCH_TITLE_SCALE = 0.88
const EYE_PREACTIVATE_PROGRESS = 0.006

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function smootherStep(value: number): number {
  const x = clamp01(value)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/**
 * One single page. Particle cloud is the entire visual medium; HTML on
 * top provides the small subtitle / meta / links. Navigation never
 * scrolls — it triggers a flow-matching transition of the particle
 * field. TOC entries, page clicks, wheel events, and touch swipes all funnel into
 * the same page controller (see flow/input.ts).
 */
function isButterflyDebug(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if ((window as unknown as { __BUTTERFLY_DEBUG?: unknown }).__BUTTERFLY_DEBUG) return true
    return new URLSearchParams(window.location.search).get('debug') === 'butterfly'
  } catch { return false }
}

export default function App() {
  const debug = isButterflyDebug()
  const experience = useStore(experienceController.store)
  const page = useStore(pageController.store)
  const introDone = debug || experience.phase !== 'booting'
  const entered = debug || experience.phase === 'entered'
  const closingPresent = page.currentId === 'about' || page.toId === 'about'
  const [closingPrepared, setClosingPrepared] = useState(false)
  const [closingSessionId, setClosingSessionId] = useState(0)
  const wasTargetingAboutRef = useRef(false)
  const closingExitProgress = page.currentId === 'about' && page.toId
    ? loopEyeExitProgress(page.progress)
    : 0
  const enteringEye = page.currentId === 'earth-observation' && page.toId === 'about'
  const eyeEntranceProgress = enteringEye
    ? clamp01((page.progress - WIND_EYE_START) / (1 - WIND_EYE_START))
    : undefined
  const eyeEntranceOpacity = enteringEye
    ? smootherStep((page.progress - WIND_EYE_START) / 0.055)
    : undefined
  const closingActive = page.currentId === 'about' || (
    page.toId === 'about' && (
      !enteringEye || page.progress >= Math.max(0, WIND_EYE_START - EYE_PREACTIVATE_PROGRESS)
    )
  )

  useEffect(() => {
    if (debug) return
    const done = () => experienceController.bootDone()
    const fallback = window.setTimeout(done, 3600)
    window.addEventListener('keyan:intro-done', done)
    return () => {
      window.clearTimeout(fallback)
      window.removeEventListener('keyan:intro-done', done)
    }
  }, [debug])

  useEffect(() => {
    if (debug || !introDone || entered) return
    const enter = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('a, button, [data-no-advance]')) return
      experienceController.enter()
    }
    window.addEventListener('click', enter)
    return () => window.removeEventListener('click', enter)
  }, [debug, introDone, entered])

  useEffect(() => {
    if (debug || !entered) return
    // Click, wheel and a deliberate vertical swipe share one controller.
    const cleanups = [installPageClick(), installPageWheel(), installPageSwipe()]
    return () => { for (const c of cleanups) c() }
  }, [debug, entered])

  useEffect(() => {
    if (debug) return
    if (entered || page.currentId === 'earth-observation' || page.toId === 'about') {
      preloadFinalEyeScene()
    }
  }, [debug, entered, page.currentId, page.toId])

  useEffect(() => {
    if (debug || !entered || closingPrepared) return
    let cancelled = false
    const prepare = () => {
      if (!cancelled) setClosingPrepared(true)
    }
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    const timeout = window.setTimeout(prepare, 900)
    const idleId = idleWindow.requestIdleCallback?.(prepare, { timeout: 700 })
    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId)
    }
  }, [debug, entered, closingPrepared])

  useEffect(() => {
    if (debug) return
    if (page.toId === 'about' && !closingPrepared) setClosingPrepared(true)
    const targetingAbout = page.toId === 'about'
    if (targetingAbout && !wasTargetingAboutRef.current) {
      setClosingSessionId((value) => value + 1)
    }
    wasTargetingAboutRef.current = targetingAbout
  }, [debug, closingPrepared, page.toId])

  if (debug) {
    return (
      <div className={styles.app} style={{ background: '#000' }}>
        <BackgroundScene />
      </div>
    )
  }

  return (
    <div className={styles.app}>
      <BackgroundScene
        entered={entered}
        researchAnchorYRatio={RESEARCH_TITLE_Y_RATIO}
        researchTitleScale={RESEARCH_TITLE_SCALE}
      />
      <FinalEyeScene
        prepare={closingPrepared || closingPresent}
        visible={closingPresent}
        active={closingActive}
        sessionId={closingSessionId}
        exitProgress={closingExitProgress}
        entranceProgress={eyeEntranceProgress}
        opacity={eyeEntranceOpacity}
      />
      <div className={`${styles.chrome} ${entered ? styles.chromeReady : styles.chromeIntro}`}>
        <PageStage />
        <TOC />
      </div>
    </div>
  )
}
