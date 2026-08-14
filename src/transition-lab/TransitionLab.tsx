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
import appStyles from '../App.module.css'
import styles from './TransitionLab.module.css'
import {
  DEFAULT_DISSOLVE_DESIGN,
  DISSOLVE_DESIGNS,
  type DissolveDesign,
} from '../flow/dissolveDesign'

// Establish the inspected state before BackgroundScene and PageStage mount;
// otherwise the lab paints one misleading Home frame on first load.
pageController.setLabTransition(0)

function phaseAt(progress: number) {
  if (progress < 0.06) return 'gaze held'
  if (progress < 0.36) return 'blink / pupil release'
  if (progress < 0.68) return 'dissolve in motion'
  if (progress < 0.74) return 'quiet handoff'
  if (progress < 0.93) return 'name gathers'
  return 'home resolves'
}

export default function TransitionLab() {
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [historyResetToken, setHistoryResetToken] = useState(0)
  const [dissolveDesign, setDissolveDesign] = useState<DissolveDesign>(DEFAULT_DISSOLVE_DESIGN)
  const rafRef = useRef(0)

  useEffect(() => {
    pageController.setLabTransition(progress)
  }, [progress])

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

    // Give React one paint to reset both feedback textures before advancing.
    rafRef.current = requestAnimationFrame(() => {
      const startedAt = performance.now()
      const tick = () => {
        const next = Math.min(1, (performance.now() - startedAt) / LOOP_TRANSITION_MS)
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

  function selectDesign(next: DissolveDesign) {
    stop()
    setDissolveDesign(next)
    setHistoryResetToken((value) => value + 1)
  }

  const selectedDesign = DISSOLVE_DESIGNS.find((design) => design.id === dissolveDesign)!

  return (
    <main className={styles.lab}>
      <BackgroundScene
        entered
        historyResetToken={historyResetToken}
        dissolveDesign={dissolveDesign}
      />
      <FinalEyeScene
        present
        exitProgress={loopEyeExitProgress(progress)}
        startSettled
        dissolveDesign={dissolveDesign}
      />
      <div className={`${appStyles.chrome} ${appStyles.chromeReady}`}>
        <PageStage />
        <TOC />
      </div>

      <aside className={styles.console} aria-label="04 to 01 transition controls" data-no-advance>
        <header>
          <div>
            <span>LOOP TRANSITION STUDIO</span>
            <strong>04 → 01</strong>
          </div>
          <output>{Math.round(progress * 100)}%</output>
        </header>
        <div className={styles.readout}>
          <span>{phaseAt(progress)}</span>
          <span>{selectedDesign.note}</span>
        </div>
        <div className={styles.designs} role="group" aria-label="Dissolve design">
          {DISSOLVE_DESIGNS.map((design) => (
            <button
              key={design.id}
              type="button"
              aria-pressed={design.id === dissolveDesign}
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
          <span>04</span><span>blink</span><span>dissolve</span><span>gather</span><span>01</span>
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={playing ? stop : replay}>{playing ? 'pause' : 'replay'}</button>
          <button type="button" onClick={() => scrub(0)}>eye</button>
          <button type="button" onClick={() => scrub(0.24)}>pupil release</button>
          <button type="button" onClick={() => scrub(0.52)}>dissolve</button>
          <button type="button" onClick={() => scrub(1)}>home</button>
          <a href="/">site ↗</a>
        </div>
      </aside>
    </main>
  )
}
