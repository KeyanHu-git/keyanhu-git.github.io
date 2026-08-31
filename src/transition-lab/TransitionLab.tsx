import {
  Profiler,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ProfilerOnRenderCallback,
} from 'react'
import BackgroundScene from '../components/BackgroundScene'
import FinalEyeScene from '../components/FinalEyeScene'
import PageStage from '../components/PageStage'
import TOC from '../components/TOC'
import {
  LOOP_TRANSITION_MS,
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
import PerformanceBench from './PerformanceBench'
import { getMeasuredRefreshBudget } from '../performance/refreshRate'
import { runtimeFrameTelemetry } from '../performance/runtimeTelemetry'
import {
  aggregateRuns,
  phaseAt,
  summarizeRun,
  type AggregateReport,
  type BenchRoute,
  type FrameSample,
  type LongTaskSample,
  type ReactCommitSample,
  type RunReport,
} from './benchMetrics'
import {
  FINE_AMBIENT_PARTICLE_MATERIAL,
} from '../engine/core/ambientMaterial'

type Route = 'eye-entry' | 'loop'

type ActiveBenchRun = {
  startedAt: number
  lastFrameAt: number
  frames: FrameSample[]
  longTasks: LongTaskSample[]
  reactCommits: ReactCommitSample[]
  observer: PerformanceObserver | null
  eyeCanvas: HTMLCanvasElement | null
  mainCanvas: HTMLCanvasElement | null
  transportPlan: string
}

type BenchQueue = {
  target: number
  reports: RunReport[]
}

const ENTRY_NOTES: Record<EyeEntryDesign, string> = {
  baseline: 'original transport — comparison control',
  unweave: 'glyph strokes loosen as coherent filaments',
  'solar-wind': 'an asymmetric current bends material into the gaze',
  afterimage: 'leading particles move before the letter-memory releases',
  'living-current': 'filaments become a continuous light-bearing current',
  'wind-dissolve': 'brief hold, then each particle shrinks, darkens, and leaves in the wind',
}

// Establish an idle source before the particle canvas mounts. The worker can
// then prepare 03 -> 04 transport before the first timing-only live replay.
pageController.setLabIdle('earth-observation')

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
  const [ambientSizeScale, setAmbientSizeScale] = useState(
    FINE_AMBIENT_PARTICLE_MATERIAL.sizeScale,
  )
  const [ambientLargeParticleRetention, setAmbientLargeParticleRetention] = useState(
    FINE_AMBIENT_PARTICLE_MATERIAL.largeParticleRetention,
  )
  const [ambientTrailVisibility, setAmbientTrailVisibility] = useState(
    FINE_AMBIENT_PARTICLE_MATERIAL.trailVisibility,
  )
  const [benchReport, setBenchReport] = useState<AggregateReport | null>(null)
  const [benchRunning, setBenchRunning] = useState(false)
  const [benchCompletedRuns, setBenchCompletedRuns] = useState(0)
  const rafRef = useRef(0)
  const preparationRafRef = useRef(0)
  const preparationResolveRef = useRef<(() => void) | null>(null)
  const replayGenerationRef = useRef(0)
  const benchDelayRef = useRef(0)
  const baselineIntervalsRef = useRef<number[]>([])
  const activeBenchRunRef = useRef<ActiveBenchRun | null>(null)
  const benchQueueRef = useRef<BenchQueue | null>(null)

  useEffect(() => {
    let calibrationRaf = 0
    let resizeTimer = 0
    let previous = 0
    const calibrate = (now: number) => {
      if (previous > 0) baselineIntervalsRef.current.push(now - previous)
      previous = now
      if (baselineIntervalsRef.current.length < 120) {
        calibrationRaf = requestAnimationFrame(calibrate)
      }
    }
    const restartCalibration = () => {
      cancelAnimationFrame(calibrationRaf)
      baselineIntervalsRef.current = []
      previous = 0
      if (!document.hidden) calibrationRaf = requestAnimationFrame(calibrate)
    }
    const onVisibilityChange = () => restartCalibration()
    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(restartCalibration, 180)
    }
    restartCalibration()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(calibrationRaf)
      window.clearTimeout(resizeTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  useEffect(() => () => {
    replayGenerationRef.current += 1
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    cancelPreparationWait()
    if (benchDelayRef.current) window.clearTimeout(benchDelayRef.current)
    activeBenchRunRef.current?.observer?.disconnect()
  }, [])

  const onProfileRender: ProfilerOnRenderCallback = (_id, _phase, actualDuration) => {
    const activeRun = activeBenchRunRef.current
    if (!activeRun) return
    activeRun.reactCommits.push({
      elapsedMs: performance.now() - activeRun.startedAt,
      durationMs: actualDuration,
    })
  }

  function beginBenchRun(startedAt: number) {
    const activeRun: ActiveBenchRun = {
      startedAt,
      lastFrameAt: startedAt,
      frames: [],
      longTasks: [],
      reactCommits: [],
      observer: null,
      eyeCanvas: document.querySelector<HTMLCanvasElement>('canvas[aria-label*="breathing particle eye"]'),
      mainCanvas: document.querySelector<HTMLCanvasElement>('canvas[data-particle-field="main"]'),
      transportPlan: document.querySelector<HTMLCanvasElement>('canvas[data-particle-field="main"]')?.dataset.transportPlan ?? 'unknown',
    }
    if ('PerformanceObserver' in window) {
      try {
        activeRun.observer = new PerformanceObserver((list) => {
          list.getEntries().forEach((entry) => {
            activeRun.longTasks.push({
              elapsedMs: entry.startTime - startedAt,
              durationMs: entry.duration,
            })
          })
        })
        activeRun.observer.observe({ entryTypes: ['longtask'] })
      } catch {
        activeRun.observer = null
      }
    }
    activeBenchRunRef.current = activeRun
  }

  function sampleBenchFrame(now: number, nextProgress: number, runRoute: BenchRoute, runWindDissolve: boolean) {
    const activeRun = activeBenchRunRef.current
    if (!activeRun) return
    const intervalMs = now - activeRun.lastFrameAt
    activeRun.lastFrameAt = now
    const freshnessWindow = Math.max(12, intervalMs * 2)
    const mainFresh = Math.abs(now - runtimeFrameTelemetry.main.sampledAt) <= freshnessWindow
    const eyeFresh = Math.abs(now - runtimeFrameTelemetry.eye.sampledAt) <= freshnessWindow
    const eyeSubmit = eyeFresh && runtimeFrameTelemetry.eye.rendered
      ? runtimeFrameTelemetry.eye.submitMs
      : 0
    const motionEnergy = mainFresh ? runtimeFrameTelemetry.main.motionEnergy : Number.NaN
    const alphaMass = mainFresh ? runtimeFrameTelemetry.main.alphaMass : Number.NaN
    const meanParticleSize = mainFresh ? runtimeFrameTelemetry.main.meanParticleSize : Number.NaN
    const transportState = activeRun.mainCanvas?.dataset.transportPlan
    if (transportState === 'prepared' || transportState === 'sync-fallback') {
      activeRun.transportPlan = transportState
    }
    activeRun.frames.push({
      intervalMs,
      progress: nextProgress,
      phase: phaseAt(runRoute, nextProgress, runWindDissolve),
      elapsedMs: now - activeRun.startedAt,
      eyeSubmitMs: Number.isFinite(eyeSubmit) ? eyeSubmit : null,
      eyeRuntimeState: activeRun.eyeCanvas?.dataset.runtimeState ?? 'not-mounted',
      mainFrameCpuMs: mainFresh ? runtimeFrameTelemetry.main.frameCpuMs : null,
      mainSimulationMs: mainFresh ? runtimeFrameTelemetry.main.simulationMs : null,
      mainSubmitMs: mainFresh ? runtimeFrameTelemetry.main.submitMs : null,
      mainGpuMs: mainFresh && runtimeFrameTelemetry.main.gpuMs >= 0
        ? runtimeFrameTelemetry.main.gpuMs
        : null,
      simulationCohorts: mainFresh ? runtimeFrameTelemetry.main.cohorts : null,
      motionEnergy: Number.isFinite(motionEnergy) ? motionEnergy : null,
      alphaMass: Number.isFinite(alphaMass) ? alphaMass : null,
      meanParticleSize: Number.isFinite(meanParticleSize) ? meanParticleSize : null,
    })
  }

  function finishBenchRun() {
    const activeRun = activeBenchRunRef.current
    if (!activeRun) return null
    activeRun.observer?.disconnect()
    activeBenchRunRef.current = null
    return summarizeRun({
      frames: activeRun.frames,
      baselineIntervals: baselineIntervalsRef.current,
      longTasks: activeRun.longTasks,
      reactCommits: activeRun.reactCommits,
      displayBudgetMs: getMeasuredRefreshBudget(),
      transportPlan: activeRun.transportPlan,
    })
  }

  function cancelBenchRun() {
    activeBenchRunRef.current?.observer?.disconnect()
    activeBenchRunRef.current = null
  }

  function stop() {
    replayGenerationRef.current += 1
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    cancelPreparationWait()
    if (benchDelayRef.current) window.clearTimeout(benchDelayRef.current)
    rafRef.current = 0
    benchDelayRef.current = 0
    cancelBenchRun()
    benchQueueRef.current = null
    setBenchRunning(false)
    setPlaying(false)
  }

  function cancelPreparationWait() {
    if (preparationRafRef.current) cancelAnimationFrame(preparationRafRef.current)
    preparationRafRef.current = 0
    const settle = preparationResolveRef.current
    preparationResolveRef.current = null
    settle?.()
  }

  function waitForPreparationFrame() {
    return new Promise<void>((resolve) => {
      const finish = () => {
        preparationRafRef.current = 0
        if (preparationResolveRef.current === finish) preparationResolveRef.current = null
        resolve()
      }
      preparationResolveRef.current = finish
      preparationRafRef.current = requestAnimationFrame(finish)
    })
  }

  function waitForPreparedTransport(generation: number) {
    return new Promise<void>((resolve) => {
      const startedAt = performance.now()
      const finish = () => {
        if (preparationRafRef.current) cancelAnimationFrame(preparationRafRef.current)
        preparationRafRef.current = 0
        if (preparationResolveRef.current === finish) preparationResolveRef.current = null
        resolve()
      }
      preparationResolveRef.current = finish
      const check = () => {
        if (generation !== replayGenerationRef.current) {
          finish()
          return
        }
        const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-particle-field="main"]')
        const state = canvas?.dataset.transportPlan
        if (state === 'worker-ready' || state === 'worker-failed' || performance.now() - startedAt >= 1200) {
          finish()
          return
        }
        preparationRafRef.current = requestAnimationFrame(check)
      }
      preparationRafRef.current = requestAnimationFrame(check)
    })
  }

  async function startReplay(measure: boolean) {
    const generation = ++replayGenerationRef.current
    setHistoryResetToken((value) => value + 1)
    setProgress(0)
    setPlaying(true)
    const runRoute = route
    const runWindDissolve = runRoute === 'eye-entry' && entryDesign === 'wind-dissolve'
    const duration = runRoute === 'eye-entry'
      ? runWindDissolve ? WIND_ENTRY_TOTAL_MS : FINAL_EYE_ENTRANCE_MS
      : LOOP_TRANSITION_MS

    const mainCanvas = document.querySelector<HTMLCanvasElement>('canvas[data-particle-field="main"]')
    if (mainCanvas && mainCanvas.dataset.transportPlan !== 'worker-ready') {
      mainCanvas.dataset.transportPlan = 'awaiting-worker'
    }
    pageController.setLabIdle(runRoute === 'eye-entry' ? 'earth-observation' : 'about')
    // Give the renderer one paint to commit the source field, then wait only
    // for off-thread transport preparation. This wait is outside measurement.
    await waitForPreparationFrame()
    if (generation !== replayGenerationRef.current) return
    await waitForPreparedTransport(generation)
    if (generation !== replayGenerationRef.current) return

    // Reset both feedback textures before advancing the particle clock.
    rafRef.current = requestAnimationFrame(() => {
      const startedAt = performance.now()
      let lastUiProgressAt = Number.NEGATIVE_INFINITY
      let renderedProgress = 0
      if (measure) beginBenchRun(startedAt)
      const tick = (now: number) => {
        const next = Math.min(1, (now - startedAt) / duration)
        // Scene RAFs registered before this playback driver have just
        // rendered the previously submitted progress at the same timestamp.
        // Attribute their costs to that progress, then submit the next state.
        if (measure) sampleBenchFrame(now, renderedProgress, runRoute, runWindDissolve)
        if (runRoute === 'eye-entry') pageController.setLabEyeEntrance(next)
        else pageController.setLabTransition(next)
        renderedProgress = next
        // Controls and DOM labels do not need to reconcile at display Hz;
        // the particle and eye renderers consume the exact controller frame.
        // During measurement the controls are hidden and renderers consume
        // the controller directly. Re-rendering this whole studio at 60 Hz
        // would benchmark the dashboard, not the production transition.
        if (next >= 1 || (!measure && now - lastUiProgressAt >= 1000 / 60)) {
          setProgress(next)
          lastUiProgressAt = now
        }
        if (next < 1) rafRef.current = requestAnimationFrame(tick)
        else {
          rafRef.current = 0
          setPlaying(false)
          if (measure) {
            const report = finishBenchRun()
            const queue = benchQueueRef.current
            if (report && queue) {
              queue.reports.push(report)
              setBenchCompletedRuns(queue.reports.length)
              if (report.verdict === 'invalid') {
                setBenchReport(aggregateRuns(queue.reports))
                benchQueueRef.current = null
                setBenchRunning(false)
              } else if (queue.reports.length < queue.target) {
                benchDelayRef.current = window.setTimeout(() => {
                  benchDelayRef.current = 0
                  void startReplay(true)
                }, 420)
              } else {
                // Do not render thousands of per-frame strip nodes between
                // runs: the benchmark must not become its own workload.
                setBenchReport(aggregateRuns(queue.reports))
                benchQueueRef.current = null
                setBenchRunning(false)
              }
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    })
  }

  function replay() {
    stop()
    void startReplay(false)
  }

  function runBenchmark() {
    stop()
    const target = 5
    benchQueueRef.current = { target, reports: [] }
    setBenchReport(null)
    setBenchCompletedRuns(0)
    setBenchRunning(true)
    void startReplay(true)
  }

  function scrub(next: number) {
    stop()
    if (next < progress - 0.004) {
      setHistoryResetToken((value) => value + 1)
    }
    if (route === 'eye-entry') pageController.setLabEyeEntrance(next)
    else pageController.setLabTransition(next)
    setProgress(next)
  }

  function selectDesign(next: EyeEntryDesign) {
    stop()
    if (route === 'eye-entry') setEntryDesign(next)
    else if (next !== 'wind-dissolve') setDissolveDesign(next)
    pageController.setLabIdle(route === 'eye-entry' ? 'earth-observation' : 'about')
    setProgress(0)
    setHistoryResetToken((value) => value + 1)
  }

  function selectRoute(next: Route) {
    if (next === route) return
    stop()
    setRoute(next)
    pageController.setLabIdle(next === 'eye-entry' ? 'earth-observation' : 'about')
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
  const phase = entryRoute
    ? windDissolve ? windPhaseAt(progress) : entryPhaseAt(progress)
    : loopPhaseAt(progress)
  const note = entryRoute ? ENTRY_NOTES[entryDesign] : selectedDesign.note
  const exactProgressSource = windDissolve || route === 'loop'
    ? pageController.getEyeFrameProgress
    : undefined
  // Match production lifecycle: the latent eye is prepared, but it does not
  // own an RAF while the 03 source page is idle. The reverse route begins on
  // the living eye and ends paused on Home.
  const eyeActive = playing || (entryRoute ? progress > 0 : progress < 1)
  const closingAmbientMaterial = useMemo(() => ({
    sizeScale: ambientSizeScale,
    largeParticleRetention: ambientLargeParticleRetention,
    trailVisibility: ambientTrailVisibility,
  }), [ambientSizeScale, ambientLargeParticleRetention, ambientTrailVisibility])

  return (
    <main className={`${styles.lab} ${benchRunning ? styles.benchmarking : ''}`}>
      <Profiler id="transition-scene" onRender={onProfileRender}>
        <>
          <BackgroundScene
            entered
            historyResetToken={historyResetToken}
            dissolveDesign={entryRoute ? undefined : dissolveDesign}
            eyeEntryDesign={entryRoute ? entryDesign : undefined}
            researchAnchorYRatio={0.2}
            researchTitleScale={0.88}
            closingAmbientMaterial={closingAmbientMaterial}
          />
          <FinalEyeScene
            prepare
            visible
            active={eyeActive}
            sessionId={historyResetToken}
            exitProgress={0}
            startSettled={!entryRoute}
            dissolveDesign={dissolveDesign}
            entranceProgress={windDissolve ? undefined : eyeFormation}
            progressSource={exactProgressSource}
          />
          <div className={`${appStyles.chrome} ${appStyles.chromeReady}`}>
            <PageStage />
            <TOC />
          </div>
        </>
      </Profiler>

      <PerformanceBench
        report={benchReport}
        running={benchRunning}
        completedRuns={benchCompletedRuns}
        targetRuns={benchQueueRef.current?.target ?? 5}
        onRun={runBenchmark}
        onCancel={stop}
      />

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
        <div className={styles.ambientControls} aria-label="Background particle material">
          <label>
            <span>background grain <output>{Math.round(ambientSizeScale * 100)}%</output></span>
            <input
              aria-label="Background particle size"
              type="range"
              min={60}
              max={100}
              step={1}
              value={Math.round(ambientSizeScale * 100)}
              onInput={(event) => setAmbientSizeScale(Number(event.currentTarget.value) / 100)}
            />
          </label>
          <label>
            <span>large-grain tail <output>{Math.round(ambientLargeParticleRetention * 100)}%</output></span>
            <input
              aria-label="Large background particle retention"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(ambientLargeParticleRetention * 100)}
              onInput={(event) => setAmbientLargeParticleRetention(Number(event.currentTarget.value) / 100)}
            />
          </label>
          <label>
            <span>trail visibility <output>{Math.round(ambientTrailVisibility * 100)}%</output></span>
            <input
              aria-label="Background trail visibility"
              type="range"
              min={75}
              max={100}
              step={1}
              value={Math.round(ambientTrailVisibility * 100)}
              onInput={(event) => setAmbientTrailVisibility(Number(event.currentTarget.value) / 100)}
            />
          </label>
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
