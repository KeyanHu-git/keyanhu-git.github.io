import { useEffect, useRef, useState } from 'react'
import BackgroundScene from '../components/BackgroundScene'
import FinalEyeScene from '../components/FinalEyeScene'
import PageStage from '../components/PageStage'
import TOC from '../components/TOC'
import {
  LOOP_TRANSITION_MS,
  loopEyeExitProgress,
  pageController,
} from '../flow/pageController'
import {
  FINAL_EYE_ENTRANCE_MS,
  WIND_DISSOLVE_END,
  WIND_ENTRY_TOTAL_MS,
  WIND_EYE_START,
} from '../flow/finalSceneTiming'
import appStyles from '../App.module.css'
import styles from './TransitionLab.module.css'
import {
  DEFAULT_DISSOLVE_DESIGN,
  DISSOLVE_DESIGNS,
  EYE_ENTRY_DESIGNS,
  type DissolveDesign,
  type EyeEntryDesign,
} from '../flow/dissolveDesign'

type Route = 'eye-entry' | 'loop'

const ENTRY_NOTES: Record<EyeEntryDesign, string> = {
  baseline: 'original transport — comparison control',
  unweave: 'glyph strokes loosen as coherent filaments',
  'solar-wind': 'an asymmetric current bends material into the gaze',
  afterimage: 'leading particles move before the letter-memory releases',
  'living-current': 'filaments become a continuous light-bearing current',
  'wind-dissolve': 'brief hold, then each particle shrinks, darkens, and leaves in the wind',
}

// Establish the inspected state before the particle canvas mounts.
pageController.setLabEyeEntrance(0)

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

function smootherStep(value: number) {
  const x = clamp01(value)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

function entryPhaseAt(progress: number) {
  if (progress < 0.08) return 'observation held'
  if (progress < 0.30) return 'glyph tissue loosens'
  if (progress < 0.56) return 'material in motion'
  if (progress < 0.78) return 'corneal capture'
  if (progress < 0.96) return 'ocular resolve'
  return 'living gaze'
}

function windPhaseAt(progress: number) {
  if (progress < 0.052) return 'word held'
  if (progress < 0.14) return 'wind catches the edges'
  if (progress < WIND_EYE_START) return 'per-particle erosion'
  if (progress < WIND_DISSOLVE_END) return 'residual current / original eye entrance'
  if (progress < 0.99) return 'original eye entrance'
  return 'living gaze'
}

function loopPhaseAt(progress: number) {
  if (progress < 0.06) return 'gaze held'
  if (progress < 0.36) return 'blink / pupil release'
  if (progress < 0.68) return 'dissolve in motion'
  if (progress < 0.74) return 'quiet handoff'
  if (progress < 0.93) return 'name gathers'
  return 'home resolves'
}

export default function TransitionLab() {
  const [route, setRoute] = useState<Route>('eye-entry')
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [historyResetToken, setHistoryResetToken] = useState(0)
  const [dissolveDesign, setDissolveDesign] = useState<DissolveDesign>(DEFAULT_DISSOLVE_DESIGN)
  const [entryDesign, setEntryDesign] = useState<EyeEntryDesign>('wind-dissolve')
  const rafRef = useRef(0)

  useEffect(() => {
    if (route === 'eye-entry') pageController.setLabEyeEntrance(progress)
    else pageController.setLabTransition(progress)
  }, [progress, route])

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
  }, [])

  function stop() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    setPlaying(false)
  }

  function replay() {
    stop()
    setHistoryResetToken((value) => value + 1)
    setProgress(0)
    setPlaying(true)
    const duration = route === 'eye-entry'
      ? entryDesign === 'wind-dissolve' ? WIND_ENTRY_TOTAL_MS : FINAL_EYE_ENTRANCE_MS
      : LOOP_TRANSITION_MS

    // Reset both feedback textures before advancing the particle clock.
    rafRef.current = requestAnimationFrame(() => {
      const startedAt = performance.now()
      const tick = () => {
        const next = Math.min(1, (performance.now() - startedAt) / duration)
        setProgress(next)
        if (next < 1) rafRef.current = requestAnimationFrame(tick)
        else {
          rafRef.current = 0
          setPlaying(false)
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    })
  }

  function scrub(next: number) {
    stop()
    if (next < progress - 0.004) {
      setHistoryResetToken((value) => value + 1)
    }
    setProgress(next)
  }

  function selectDesign(next: EyeEntryDesign) {
    stop()
    if (route === 'eye-entry') setEntryDesign(next)
    else if (next !== 'wind-dissolve') setDissolveDesign(next)
    setProgress(0)
    setHistoryResetToken((value) => value + 1)
  }

  function selectRoute(next: Route) {
    if (next === route) return
    stop()
    setRoute(next)
    setProgress(0)
    setHistoryResetToken((value) => value + 1)
  }

  const entryRoute = route === 'eye-entry'
  const windDissolve = entryRoute && entryDesign === 'wind-dissolve'
  const availableDesigns = entryRoute ? EYE_ENTRY_DESIGNS : DISSOLVE_DESIGNS
  const selectedDesign = availableDesigns.find((design) => (
    design.id === (entryRoute ? entryDesign : dissolveDesign)
  ))!
  const eyeStart = windDissolve ? WIND_EYE_START : 0.09
  const eyeFormation = route === 'eye-entry'
    ? windDissolve
      // Preserve the original renderer's linear 0 -> 1 entrance clock.
      // Its own anatomical easing remains the only easing in the eye.
      ? clamp01((progress - eyeStart) / (1 - eyeStart))
      : smootherStep((progress - eyeStart) / (1 - eyeStart))
    : undefined
  const eyeOpacity = route === 'eye-entry'
    ? windDissolve
      // The eye clock still begins at the authored handoff, but the renderer
      // no longer switches on as a complete layer in a single frame.
      ? smootherStep((progress - eyeStart) / 0.055)
      : smootherStep((progress - 0.08) / 0.20)
    : 1
  const phase = entryRoute
    ? windDissolve ? windPhaseAt(progress) : entryPhaseAt(progress)
    : loopPhaseAt(progress)
  const note = entryRoute ? ENTRY_NOTES[entryDesign] : selectedDesign.note

  return (
    <main className={styles.lab}>
      <BackgroundScene
        entered
        historyResetToken={historyResetToken}
        dissolveDesign={entryRoute ? undefined : dissolveDesign}
        eyeEntryDesign={entryRoute ? entryDesign : undefined}
        researchAnchorYRatio={0.2}
        researchTitleScale={0.88}
      />
      <FinalEyeScene
        prepare
        visible
        active={route === 'loop' || progress >= Math.max(0, eyeStart - 0.006)}
        sessionId={historyResetToken}
        exitProgress={entryRoute ? 0 : loopEyeExitProgress(progress)}
        startSettled={!entryRoute}
        dissolveDesign={dissolveDesign}
        entranceProgress={eyeFormation}
        opacity={eyeOpacity}
      />
      <div className={`${appStyles.chrome} ${appStyles.chromeReady}`}>
        <PageStage />
        <TOC />
      </div>

      <aside className={styles.console} aria-label="Particle transition controls" data-no-advance>
        <header>
          <div>
            <span>PARTICLE TRANSITION STUDIO</span>
            <strong>{entryRoute ? '03 → 04' : '04 → 01'}</strong>
          </div>
          <output>{Math.round(progress * 100)}%</output>
        </header>
        <div className={styles.routes} role="group" aria-label="Transition route">
          <button type="button" aria-pressed={entryRoute} onClick={() => selectRoute('eye-entry')}>03 → 04</button>
          <button type="button" aria-pressed={!entryRoute} onClick={() => selectRoute('loop')}>04 → 01</button>
        </div>
        <div className={styles.readout}>
          <span>{phase}</span>
          <span>{note}</span>
        </div>
        <div className={styles.designs} role="group" aria-label="Particle material language">
          {availableDesigns.map((design) => (
            <button
              key={design.id}
              type="button"
              aria-pressed={design.id === (entryRoute ? entryDesign : dissolveDesign)}
              onClick={() => selectDesign(design.id)}
            >
              {design.label}
            </button>
          ))}
        </div>
        <input
          aria-label="Transition timeline"
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onInput={(event) => scrub(Number(event.currentTarget.value) / 1000)}
        />
        <div className={styles.markers} aria-hidden="true">
          {entryRoute ? windDissolve ? (
            <><span>word</span><span>wind</span><span>eye</span><span>residue</span><span>living</span></>
          ) : (
            <><span>word</span><span>loosen</span><span>transport</span><span>capture</span><span>eye</span></>
          ) : (
            <><span>04</span><span>blink</span><span>dissolve</span><span>gather</span><span>01</span></>
          )}
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={playing ? stop : replay}>{playing ? 'pause' : 'replay'}</button>
          {entryRoute ? windDissolve ? (
            <>
              <button type="button" onClick={() => scrub(0)}>word</button>
              <button type="button" onClick={() => scrub(0.12)}>wind</button>
              <button type="button" onClick={() => scrub(0.22)}>vanish</button>
              <button type="button" onClick={() => scrub(WIND_EYE_START)}>eye</button>
              <button type="button" onClick={() => scrub(WIND_DISSOLVE_END - 0.008)}>residue</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => scrub(0)}>word</button>
              <button type="button" onClick={() => scrub(0.24)}>loosen</button>
              <button type="button" onClick={() => scrub(0.48)}>transport</button>
              <button type="button" onClick={() => scrub(0.72)}>capture</button>
              <button type="button" onClick={() => scrub(1)}>eye</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => scrub(0)}>eye</button>
              <button type="button" onClick={() => scrub(0.24)}>pupil release</button>
              <button type="button" onClick={() => scrub(0.52)}>dissolve</button>
              <button type="button" onClick={() => scrub(1)}>home</button>
            </>
          )}
          <a href="/">site ↗</a>
        </div>
      </aside>
    </main>
  )
}
