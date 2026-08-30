// Moved from particles.ts (main render() function)
//
// What's here: per-frame: field-identity diff, pose/flap update, interaction hook, particle sim,
//              FBO ping-pong, present.
// What's NOT here: per-particle force computation (./forces.ts), cross-pool interaction registry
//                  (./interactions.ts), butterfly geometry (../butterfly/target.ts), wing pattern
//                  (../butterfly/pattern.ts).

import type { Particle, ParticleStage } from '../core/types'
import type { TargetField } from '../textTargets'
import type { DebugFreezeCfg } from '../debug/freeze'
import type { Trajectory } from '../motion/trajectory'
import type { FBO } from '../gpu/fbo'
import { destroyFbo, makeFbo } from '../gpu/fbo'
import { particleVisualScaleForViewport, STRIDE, titleParticleScaleForViewport } from '../core/constants'
import { PALETTE, pickHue } from '../pools/palette'
import {
  applyTitleTargetPlan,
  assignFromRandom,
  assignToOptimal,
  commitArrival,
  type TitleTargetPlan,
} from '../pools/titleField'
import { TitlePlanCompiler } from '../transport/titlePlanCompiler'
import { applyParticleForces } from './forces'
import { runInteractions } from './interactions'
import { flapState, updateFlapPhase } from '../motion/flap'
import { bodyPose, updateBodyPose } from '../motion/pose'
import {
  butterflyTarget,
  prepareButterflyContext,
  type ButterflyContext,
  type ButterflyOut,
} from '../butterfly/target'
import { applyWingPattern, type PatternDrawAttrs } from '../butterfly/pattern'
import { SPINE_HALF, FW_ROOT_Z, HW_ROOT_Z } from '../butterfly/constants'
import { createWingWakeContext, sampleWingWake, type WingWakeSample } from './wingWake'
import { introProgress, sampleIntroWeights, smoothstep } from '../intro/timeline'
import {
  FINAL_BUTTERFLY_DISSOLVE_MS,
  WIND_DISSOLVE_END,
  WIND_EYE_START,
} from '../../flow/finalSceneTiming'
import { getMeasuredRefreshBudget } from '../../performance/refreshRate'
import { runtimeFrameTelemetry } from '../../performance/runtimeTelemetry'
import {
  cadenceCorrectedFeedbackFade,
  maximumSimulationCohorts,
  simulationWorkBudget,
} from '../../performance/framePolicy'
import { WebGlGpuTimer } from '../../performance/webglGpuTimer'
import { sampleStochasticLight } from '../ambient/stochasticLight'

export interface RenderLoopGL {
  gl: WebGLRenderingContext
  progParticle: WebGLProgram
  progFade: WebGLProgram
  progPresent: WebGLProgram
  aPos: number
  aSize: number
  aColor: number
  uViewport: WebGLUniformLocation | null
  uDprP: WebGLUniformLocation | null
  uEdgePower: WebGLUniformLocation | null
  aQuadFade: number
  uPrev: WebGLUniformLocation | null
  uFade: WebGLUniformLocation | null
  aQuadPresent: number
  uPresTex: WebGLUniformLocation | null
  particleBuf: WebGLBuffer
  quadBuf: WebGLBuffer
}

export interface RenderLoopDeps {
  glState: RenderLoopGL
  particles: Particle[]
  titleIdx: Int32Array
  stage: ParticleStage
  trajectory: Trajectory
  debugFreeze: DebugFreezeCfg | null
  /** Mouse state holder; loop reads .x/.y on every frame. */
  mouse: {
    x: number
    y: number
    vx: number
    vy: number
    lastMove: number
  }
  /** Viewport state holder; loop reads/writes via getters on every frame. */
  viewport: {
    W: number
    H: number
    pixW: number
    pixH: number
    dpr: number
    fboA: FBO
    fboB: FBO
  }
  /**
   * Called once at the very top of every frame, before any GL work, to
   * apply a pending viewport resize in lockstep with rendering. This is
   * what keeps a window drag from strobing the trail buffer or leaving a
   * stretched ghost — the backing store + FBOs are reallocated at most
   * once per painted frame and are presented in the same frame.
   */
  syncViewport?: () => void
  /** DEV-only, low-rate aggregate telemetry sink for Transition Lab. */
  telemetryCanvas?: HTMLCanvasElement
}

export interface RenderLoopHandle {
  start(): void
  stop(): void
  dispose(): void
  isRunning(): boolean
  prepareTransition(field: TargetField): boolean
}

export function createRenderLoop(deps: RenderLoopDeps): RenderLoopHandle {
  const { glState, particles, titleIdx, stage, trajectory, debugFreeze, mouse, viewport, syncViewport, telemetryCanvas } = deps
  const { gl } = glState

  let raf = 0
  let running = false
  const t0 = performance.now()
  const data = new Float32Array(particles.length * STRIDE)
  let bindCur = 0
  let lastCurrentField: TargetField | null = null
  let lastNextField: TargetField | null = null
  let preparedFromField: TargetField | null = null
  const preparedPlans = new Map<TargetField, TitleTargetPlan>()
  const pendingPlans = new Set<TargetField>()
  const titlePlanCompiler = new TitlePlanCompiler()
  let planGeneration = 0
  let introStarted = false
  let introStart = 0
  let introDone = !!debugFreeze
  let introDoneEventSent = !!debugFreeze
  let butterflyDissolve = 0
  let butterflyDissolveStartedAt = -1
  let butterflyExitFrom = 0
  let wasExitingEye = false
  const collectVisualTelemetry = import.meta.env.DEV
    && window.location.pathname.endsWith('/transition-lab')
    && !!telemetryCanvas
  const gpuTimer = collectVisualTelemetry ? new WebGlGpuTimer(gl) : null
  let telemetryPrimed = false
  let telemetryLastAt = t0
  let timingReportedAt = t0
  let lastFrameAt = t0
  let simulationCohorts = 1
  let simulationCohort = 0
  const cohortLastUpdateAt = new Float64Array([t0, t0, t0, t0])
  const referenceFrameMs = 1000 / 180
  // Pools are allocated contiguously (title -> butterfly -> noise). Both
  // information-bearing title material and ambient noise advance on every
  // presentation tick. Freezing either pool between cohorts turns continuous
  // flow into stop/jump pulses around letters or across the background.
  const titleParticleCountCandidate = particles.findIndex(
    (particle) => particle.src !== 'title',
  )
  const titleParticleCount = titleParticleCountCandidate < 0
    ? particles.length
    : titleParticleCountCandidate
  const backgroundStartIndex = particles.findIndex((particle) => particle.src === 'noise')
  const deferredEndIndex = backgroundStartIndex < 0
    ? particles.length
    : backgroundStartIndex
  const deferredParticleCount = Math.max(0, deferredEndIndex - titleParticleCount)
  let estimatedDeferredSimulationMs = 0
  let estimatedContinuousSimulationMs = 0
  let lastCohortAdjustmentAt = t0
  let lastCohortChangeAt = t0
  const cadenceWindow = new Float32Array(48)
  const cadenceScratch = new Float32Array(cadenceWindow.length)
  let cadenceSampleCount = 0
  let cadenceCursor = 0
  let forceFullSimulation = true
  let latestWorkBudgetMs = 0
  let latestMaxCohorts = 1
  const telemetryStride = 127
  const telemetrySampleCount = Math.ceil(particles.length / telemetryStride)
  const telemetryPrevious = new Float32Array(telemetrySampleCount * 4)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Reused for every particle. The previous object literal and [fx, fy]
  // tuple allocated more than twenty thousand short-lived objects per frame.
  const forceContext = {
    atx: 0,
    aty: 0,
    hasAbsTarget: false,
    fx: 0,
    fy: 0,
    bindCur: 0,
    inFlight: false,
    flightEase: 0,
    observerWake: 0,
    observerSide: 0,
    observerUX: 0,
    observerUY: 0,
    observerNX: 0,
    observerNY: 0,
    W: viewport.W,
    H: viewport.H,
    windX: 0,
    windY: 0,
    timeScale: 1,
  }

  /** easeInOutCubic — symmetric ease for the flow-matching lerp. */
  const easeInOutCubic = (x: number) =>
    x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

  const wingFrame: ButterflyOut = { x: 0, y: 0, scale: 1 }
  const bfCtx: ButterflyContext = {
    bx: 0, by: 0, bz: 0,
    R: bodyPose.R,
    yawRate: 0, pitch: 0,
    flapPhi: 0,
    W: 0, H: 0,
    scatterEnabled: !debugFreeze,
    projectionOriginX: 0,
    projectionOriginY: 0,
    projectionScaleX: 0,
    projectionScaleY: 0,
    perspectiveScale: 1,
  }
  const patternAttrs: PatternDrawAttrs = {
    r: 0, g: 0, b: 0, drawSize: 0, patternAlphaMul: 1
  }
  const wingWakeSample: WingWakeSample = { x: 0, y: 0, energy: 0 }

  const notifyIntroDone = () => {
    if (introDoneEventSent) return
    introDoneEventSent = true
    window.dispatchEvent(new CustomEvent('keyan:intro-done'))
  }

  const render = () => {
    if (!running) return
    const cpuFrameStartedAt = performance.now()
    const rafNow = performance.now()
    // Apply any window resize that landed since the last frame, in lockstep
    // with this frame's draw. Must run before any FBO is bound below.
    const previousViewportW = viewport.W
    const previousViewportH = viewport.H
    syncViewport?.()
    if (viewport.W !== previousViewportW || viewport.H !== previousViewportH) {
      forceFullSimulation = true
    }
    const frameNow = rafNow
    const deliveredFrameMs = Math.max(0.5, Math.min(50, frameNow - lastFrameAt))
    const timeScale = Math.max(0.25, Math.min(3, deliveredFrameMs / referenceFrameMs))
    cadenceWindow[cadenceCursor] = deliveredFrameMs
    cadenceCursor = (cadenceCursor + 1) % cadenceWindow.length
    cadenceSampleCount = Math.min(cadenceWindow.length, cadenceSampleCount + 1)
    lastFrameAt = frameNow
    const t = (frameNow - t0) / 1000
    const compactViewport = Math.min(viewport.W, viewport.H) < 600
    const particleVisualScale = particleVisualScaleForViewport(viewport.W, viewport.H)
    const titleParticleScale = titleParticleScaleForViewport(viewport.W, viewport.H)
    const telemetryDeltaMs = Math.max(1, rafNow - telemetryLastAt)
    let telemetryMotion = 0
    let telemetryAlpha = 0
    let telemetrySize = 0
    let telemetryCount = 0
    let telemetryNoiseCount = 0
    let telemetryNoiseLightCount = 0
    let telemetryNoiseLightMass = 0

    // (a) currentField identity changed
    if (stage.currentField !== lastCurrentField) {
      if (lastNextField !== null && stage.currentField === lastNextField) {
        // controller committed an arrival — particles are already at the
        // To coordinates, so copy To→From rather than re-sample.
        commitArrival(particles, titleIdx)
      } else if (stage.currentField) {
        // initial assignment, or a force-reset
        assignFromRandom(particles, titleIdx, stage.currentField)
      }
      // (no field → title particles fall back to free drift via cf-null branch)
      lastCurrentField = stage.currentField
      preparedFromField = stage.currentField
      preparedPlans.clear()
      pendingPlans.clear()
      planGeneration += 1
    }
    // (b) nextField identity changed
    if (stage.nextField !== lastNextField) {
      if (stage.nextField !== null) {
        const prepared = preparedFromField === stage.currentField
          ? preparedPlans.get(stage.nextField)
          : undefined
        const planStartedAt = performance.now()
        if (prepared) applyTitleTargetPlan(particles, titleIdx, prepared)
        else assignToOptimal(particles, titleIdx, stage.nextField)
        if (collectVisualTelemetry && telemetryCanvas) {
          telemetryCanvas.dataset.transportPlan = prepared ? 'prepared' : 'sync-fallback'
          telemetryCanvas.dataset.transportApplyMs = (performance.now() - planStartedAt).toFixed(2)
        }
      }
      preparedPlans.clear()
      pendingPlans.clear()
      planGeneration += 1
      lastNextField = stage.nextField
    }

    // bind decay (gentle smoothing only — nothing crashes any more)
    const bindSmooth = stage.bind < bindCur ? 0.14 : 0.07
    const scaledBindSmooth = 1 - Math.pow(1 - bindSmooth, timeScale)
    bindCur += (stage.bind - bindCur) * scaledBindSmooth

    const cf = stage.currentField
    const nf = stage.nextField
    const fox = cf ? stage.cx - cf.width / 2 : 0
    const foy = cf ? stage.cy - cf.height / 2 : 0
    const foxNext = nf ? stage.cx - nf.width / 2 : fox
    const foyNext = nf ? stage.cy - nf.height / 2 : foy
    const inFlight = nf !== null
    const fromEyeHandoff = cf?.kind === 'handoff'
    const toEyeHandoff = nf?.kind === 'handoff'
    const eyeToHomeRoute = !!fromEyeHandoff && inFlight && !toEyeHandoff
    const eyeEnteringOrPresent = toEyeHandoff || (fromEyeHandoff && !inFlight)
    const eyeExiting = eyeToHomeRoute
    const eyeEntryDesign = toEyeHandoff ? stage.eyeEntryDesign : null

    if (eyeEnteringOrPresent) {
      if (butterflyDissolveStartedAt < 0) {
        butterflyDissolveStartedAt = frameNow
      }
      const raw = reducedMotion
        ? 1
        : Math.min(1, (frameNow - butterflyDissolveStartedAt) / FINAL_BUTTERFLY_DISSOLVE_MS)
      butterflyDissolve = raw
      wasExitingEye = false
    } else if (eyeExiting) {
      if (!wasExitingEye) butterflyExitFrom = butterflyDissolve
      // Do not refill the screen with the Home butterfly while the eye's
      // title particles are still dissolving. The middle beat stays quiet;
      // ambient structure returns together with the gathering name.
      const butterflyReturn = smoothstep(0.70, 0.98, stage.transition)
      butterflyDissolve = reducedMotion
        ? 0
        : butterflyExitFrom * (1 - butterflyReturn)
      wasExitingEye = true
    } else {
      butterflyDissolve = 0
      butterflyDissolveStartedAt = -1
      wasExitingEye = false
    }
    const mouseAge = frameNow - mouse.lastMove
    const mouseSpeed = Math.hypot(mouse.vx, mouse.vy)
    const observerActive =
      mouse.x > -1e5 && mouseAge < 190 && mouseSpeed > 0.35
    const observerUX = observerActive ? mouse.vx / mouseSpeed : 0
    const observerUY = observerActive ? mouse.vy / mouseSpeed : 0
    const observerNX = -observerUY
    const observerNY = observerUX
    const observerWakeLength = Math.min(260, Math.max(80, mouseSpeed * 9))
    const flightEase = inFlight ? 1 : 0
    if (!introStarted && cf) {
      introStarted = true
      introStart = t
    }
    const intro = introDone
      ? sampleIntroWeights(true, Number.POSITIVE_INFINITY)
      : sampleIntroWeights(introStarted, t - introStart)
    if (!debugFreeze && !introDone && introStarted && !intro.active) {
      introDone = true
      notifyIntroDone()
    }
    // Title ink is now a pure function of transport progress. It starts
    // strengthening halfway through a title morph, so brightness and grain
    // finish before commit instead of popping after the shape has arrived.
    const titleTransportInk = inFlight
      ? 0.86 + 0.14 * smoothstep(0.50, 1, stage.transition)
      : 1
    const entryProgress = Math.max(0, Math.min(1, stage.entryProgress))

    // Flap phase + body pose once per frame. Order matters: pose
    // reads from flapState for the lift bob.
    updateFlapPhase(t, debugFreeze)
    updateBodyPose(t, trajectory, debugFreeze)

    // Refresh ButterflyContext snapshot for this frame.
    bfCtx.bx = bodyPose.x
    bfCtx.by = bodyPose.y
    bfCtx.bz = bodyPose.z
    bfCtx.R = bodyPose.R
    bfCtx.yawRate = bodyPose.yawRate
    bfCtx.pitch = bodyPose.pitch
    bfCtx.flapPhi = flapState.phi
    bfCtx.W = viewport.W
    bfCtx.H = viewport.H
    bfCtx.scatterEnabled = !debugFreeze
    prepareButterflyContext(bfCtx)
    const wingWakeCtx = createWingWakeContext(bodyPose, flapState.phi, viewport.W, viewport.H)
    const butterflyCx = wingWakeCtx.cx
    const butterflyCy = wingWakeCtx.cy
    const butterflyScale = wingWakeCtx.scale

    // Cross-pool interactions (currently no-op; extension hook).
    runInteractions(particles, t)

    // ===== SIM + WRITE BUFFER =====
    const simulationCoreStartedAt = performance.now()
    const completedFullPass = forceFullSimulation
    const activeCohorts = completedFullPass ? 1 : simulationCohorts
    const activeCohort = completedFullPass ? 0 : simulationCohort
    const simulationTimeScale = forceFullSimulation
      ? timeScale
      : Math.max(
          0.25,
          Math.min(6, (frameNow - cohortLastUpdateAt[activeCohort]) / referenceFrameMs),
        )
    cohortLastUpdateAt[activeCohort] = frameNow
    const titleWorkCount = titleParticleCount
    const deferredWorkCount = activeCohort < deferredParticleCount
      ? Math.ceil((deferredParticleCount - activeCohort) / activeCohorts)
      : 0
    const backgroundWorkCount = particles.length - deferredEndIndex
    const scheduledWorkCount = titleWorkCount + deferredWorkCount + backgroundWorkCount
    let titleSimulationFinishedAt = -1
    let deferredSimulationFinishedAt = -1
    const deferredObserverInkDecay = Math.pow(0.982, simulationTimeScale)
    const continuousObserverInkDecay = Math.pow(0.982, timeScale)
    // Only butterfly anatomy may be amortised at very high refresh rates.
    // The virtual schedule keeps title and noise continuous without scanning
    // the full array or adding a per-particle modulo branch.
    for (let workIndex = 0; workIndex < scheduledWorkCount; workIndex++) {
      if (workIndex === titleWorkCount) {
        titleSimulationFinishedAt = performance.now()
      }
      if (workIndex === titleWorkCount + deferredWorkCount) {
        deferredSimulationFinishedAt = performance.now()
      }
      const i = workIndex < titleWorkCount
        ? workIndex
        : workIndex < titleWorkCount + deferredWorkCount
          ? titleParticleCount
            + activeCohort
            + (workIndex - titleWorkCount) * activeCohorts
          : deferredEndIndex + workIndex - titleWorkCount - deferredWorkCount
      const p = particles[i]
      let o = i * STRIDE
      const isTitle     = p.src === 'title'
      const isButterfly = p.src === 'butterfly'
      const isNoise     = p.src === 'noise'
      const particleTimeScale = isButterfly ? simulationTimeScale : timeScale
      const observerInkDecay = isButterfly
        ? deferredObserverInkDecay
        : continuousObserverInkDecay

      // Once the authored residual-current window has ended, title material
      // is optically absent. Park it directly in the corneal reservoir and
      // stop evaluating its expensive wind/colour path. The butterfly is
      // likewise skipped only after its anatomical dissolve is complete.
      // Both pools resume while still invisible on the reverse transition.
      const titleDormant = isTitle && eyeEnteringOrPresent &&
        (!inFlight || stage.transition >= WIND_DISSOLVE_END)
      const butterflyDormant = isButterfly && eyeEnteringOrPresent &&
        butterflyDissolve >= 0.999
      if (titleDormant || butterflyDormant) {
        if (titleDormant) {
          p.x = inFlight ? foxNext + p.ltxTo : fox + p.ltxFrom
          p.y = inFlight ? foyNext + p.ltyTo : foy + p.ltyFrom
          p.vx = 0
          p.vy = 0
        }
        data[o++] = p.x
        data[o++] = p.y
        data[o++] = 0
        data[o++] = 0
        data[o++] = 0
        data[o++] = 0
        data[o++] = 0
        continue
      }

      // Dense particle fields do not require every individual point to be
      // integrated on the same display tick. Interleaved cohorts preserve
      // the complete draw buffer and update different material samples each
      // refresh; their time step expands by the same factor, so motion speed
      // and damping remain wall-clock invariant on 60–360 Hz displays.
      // Inline the tiny flow field to avoid allocating one [x, y] tuple per
      // particle per frame. The equations and values are unchanged.
      // A fully bound title has zero flow-field blend in applyParticleForces.
      // Avoid four transcendental calls for the 55% title pool when their
      // result is mathematically multiplied by zero. Butterfly and ambient
      // material keep the exact authored field.
      const needsFlowField = !isTitle || !cf || bindCur < 0.999
      const fx = needsFlowField
        ? Math.sin(p.y * 0.0035 + t * 0.4) - Math.cos(p.x * 0.0026 + t * 0.3) * 0.6
        : 0
      const fy = needsFlowField
        ? -Math.cos(p.x * 0.0035 + t * 0.35) + Math.sin(p.y * 0.0026 + t * 0.32) * 0.6
        : 0
      let observerWake = 0
      let observerSide = 0
      if (observerActive) {
        const relX = p.x - mouse.x
        const relY = p.y - mouse.y
        const along = relX * observerUX + relY * observerUY
        const across = relX * observerNX + relY * observerNY
        const alongUnit = (along + observerWakeLength * 0.38) /
          (observerWakeLength * 0.62)
        const acrossUnit = across / 59.39696961966999 // sqrt(2) * 42
        // Past this envelope the wake is below the existing 0.012 visual
        // threshold, so expensive exponentials cannot affect a drawn pixel.
        if (Math.abs(alongUnit) < 3 && Math.abs(acrossUnit) < 3) {
          const alongGate = Math.exp(-(alongUnit * alongUnit))
          const acrossGate = Math.exp(-(acrossUnit * acrossUnit))
          observerWake = alongGate * acrossGate
          if (observerWake > 0.012) observerSide = Math.tanh(across / 15)
        }
      }
      p.observerInk = Math.max(
        p.observerInk * observerInkDecay,
        observerWake
      )

      // per-particle transition phase: each particle starts late by
      // startDelay (in normalised progress units), so the cloud arrives
      // as a wave rather than a synchronous snap.
      let pT = 0
      let eyeReleaseT = 0
      if (inFlight) {
        if (eyeToHomeRoute) {
          // One continuous travel parameter carries each particle all the
          // way through the latent field. The old release/gather pair put a
          // smoothstep on both sides of cloudCrossing, making velocity reach
          // zero there and visibly restarting the whole sheet of particles.
          const releaseStart = 0.25 + p.startDelay * 0.20
          // Do not let the whole title pool hit the endpoint in the same
          // 90-94% frame band.  Carry the existing per-particle order all the
          // way through capture so the glyph closes as a travelling front.
          const settleAt = 0.90 + p.startDelay * 0.34 + p.hueSeed * 0.012
          pT = smoothstep(releaseStart, settleAt, stage.transition)
          eyeReleaseT = Math.min(1, pT * 2)
        } else if (toEyeHandoff && eyeEntryDesign) {
          const sourceU = cf ? Math.max(0, Math.min(1, p.ltxFrom / Math.max(1, cf.width))) : 0.5
          const sourceV = cf ? Math.max(0, Math.min(1, p.ltyFrom / Math.max(1, cf.height))) : 0.5
          let releaseStart = p.startDelay
          let settleAt = 1

          if (eyeEntryDesign === 'unweave') {
            const filamentOrder = p.hueSeed * 0.62 + (1 - sourceV) * 0.38
            releaseStart = 0.035 + filamentOrder * 0.29
            settleAt = 0.87 + p.startDelay * 0.24
          } else if (eyeEntryDesign === 'solar-wind') {
            releaseStart = 0.025 + (1 - sourceU) * 0.12 + p.startDelay * 0.18
            settleAt = 0.84 + p.hueSeed * 0.10
          } else if (eyeEntryDesign === 'afterimage') {
            const structuralHold = p.hueSeed < 0.30 ? 0.31 : p.startDelay * 0.22
            releaseStart = 0.025 + structuralHold
            settleAt = 0.93 + p.startDelay * 0.12
          } else if (eyeEntryDesign === 'wind-dissolve') {
            // The original eye cue remains fixed at 1.5 s. Wind erosion owns
            // a longer 2.5 s material clock: by the eye cue the glyph has
            // already lost its identity, leaving only small, dim dust that
            // finishes travelling without postponing or masking the eye.
            releaseStart = WIND_DISSOLVE_END * (
              0.08 + p.hueSeed * 0.10 + p.startDelay * 0.055
            )
            settleAt = WIND_DISSOLVE_END * (
              0.84 + p.hueSeed * 0.075 + p.startDelay * 0.040
            )
          } else if (eyeEntryDesign === 'living-current') {
            const livingOrder = p.hueSeed * 0.56 + sourceU * 0.16 + (1 - sourceV) * 0.28
            releaseStart = 0.035 + livingOrder * 0.25
            settleAt = 0.88 + p.startDelay * 0.18
          }

          const span = Math.max(0.08, settleAt - releaseStart)
          pT = smoothstep(0, 1, (stage.transition - releaseStart) / span)
        } else {
          const span = 1 - p.startDelay
          pT = Math.max(0, Math.min(1, (stage.transition - p.startDelay) / span))
          pT = easeInOutCubic(pT)
        }
      }

      const isSpine     = isButterfly && p.bKind === 1
      const isAntenna   = isButterfly && p.bKind === 2
      const isWing      = isButterfly && p.bKind === 0
      const isJunction  = isButterfly && p.bKind === 3
      let butterflyParticleFade = 0
      let butterflyParticleUnravel = 0
      let butterflyScatterStrength = 0

      if (isButterfly && !debugFreeze && butterflyDissolve > 0.001) {
        // Anatomical dissolve score. Wing tips leave first, then wing roots,
        // antennae, junctions, and finally the spine from both ends inward.
        // Existing per-particle attributes provide a restrained stagger.
        const jitter = (p.hueSeed - 0.5) * 0.026
        let fadeStart = 0
        let fadeEnd = 1

        if (isWing) {
          const hindwingDelay = p.bWing === 1 ? 0.035 : 0
          fadeStart = 0.035 + (1 - p.bU) * 0.165 + hindwingDelay + jitter
          fadeEnd = fadeStart + 0.36
          butterflyScatterStrength = 1
        } else if (isAntenna) {
          fadeStart = 0.43 + (1 - p.bU) * 0.075 + jitter
          fadeEnd = fadeStart + 0.24
          butterflyScatterStrength = 0.42
        } else if (isJunction) {
          fadeStart = 0.63 + jitter
          fadeEnd = fadeStart + 0.20
          butterflyScatterStrength = 0.08
        } else {
          const distanceFromThorax = Math.abs(p.bU * 2 - 1)
          fadeStart = 0.70 + (1 - distanceFromThorax) * 0.115 + jitter
          fadeEnd = Math.min(1, fadeStart + 0.18)
        }

        butterflyParticleFade = smoothstep(
          fadeStart,
          fadeEnd,
          butterflyDissolve
        )
        if (butterflyScatterStrength > 0) {
          butterflyParticleUnravel = smoothstep(
            Math.max(0, fadeStart - 0.035),
            Math.min(fadeEnd, fadeStart + 0.27),
            butterflyDissolve
          )
        }
      }
      let titleWake = 0
      let noiseWake = 0
      let windX = 0
      let windY = 0

      if (isNoise && (!intro.active || intro.butterflyMaterial > 0.65)) {
        sampleWingWake(wingWakeCtx, p.x, p.y, p.depth, p.hueSeed, t, wingWakeSample)
        noiseWake = wingWakeSample.energy
        windX = wingWakeSample.x
        windY = wingWakeSample.y
      }
      let introTitleForm = 1
      let introButterflyForm = 1

      // resolved absolute target — depends on source
      let atx = 0, aty = 0
      let hasAbsTarget = false
      let bfScale = 1     // butterfly depth scale, used later for size/alpha
      if (isTitle && cf) {
        // OT-paired lerp From → To with per-particle phase
        const atxFrom = fox + p.ltxFrom
        const atyFrom = foy + p.ltyFrom
        const atxTo   = foxNext + p.ltxTo
        const atyTo   = foyNext + p.ltyTo
        if (inFlight) {
          if (eyeToHomeRoute) {
            // The handoff field is an invisible corneal reservoir. It must
            // never be exposed as the midpoint geometry. Route particles
            // through a wide, asymmetric latent flow field before gathering
            // them into the Home glyphs.
            const cloudU = p.introX / Math.max(1, viewport.W)
            const cloudV = p.introY / Math.max(1, viewport.H)
            const design = stage.dissolveDesign
            const living = design === 'living-current'
            const unweave = design === 'unweave'
            const solar = design === 'solar-wind'
            const afterimage = design === 'afterimage'
            const band = Math.sin(p.hueSeed * Math.PI * 8 + p.introDepth * 2.7)
            let cloudX = viewport.W * (
              0.50 + (cloudU - 0.50) * 0.90 +
              Math.sin(cloudU * 17.3 + p.hueSeed * 29.1) * 0.055
            ) + Math.sin(t * 0.32 + p.hueSeed * 41.0) * 12
            let cloudY = viewport.H * (
              0.43 + (cloudV - 0.50) * 0.48 +
              Math.sin(cloudU * 12.6 + p.introDepth * 5.2) * 0.075
            ) + Math.cos(t * 0.27 + p.hueSeed * 37.0) * 10

            if (unweave || living) {
              // Preserve short anatomical lanes before the wider current
              // takes over. Neighbouring particles form filaments instead of
              // receiving independent radial impulses.
              cloudX = viewport.W * (0.44 + (cloudU - 0.5) * 0.68) + band * viewport.W * 0.055
              cloudY = viewport.H * (0.42 + (cloudV - 0.5) * 0.30) + band * viewport.H * 0.085
            }
            if (solar || living) {
              const takeover = living ? smoothstep(0.26, 0.68, pT) : 1
              const windX = viewport.W * (0.69 + cloudU * 0.30) + band * viewport.W * 0.07
              const windY = viewport.H * (0.27 + cloudV * 0.32) + band * viewport.H * 0.10
              cloudX += (windX - cloudX) * takeover
              cloudY += (windY - cloudY) * takeover
            } else if (afterimage) {
              cloudX = viewport.W * (0.54 + (cloudU - 0.5) * 0.52) + band * viewport.W * 0.035
              cloudY = viewport.H * (0.40 + (cloudV - 0.5) * 0.28) + band * viewport.H * 0.055
            }

            // A quartic keeps the authored cloud crossing at t=.5, but gives
            // the Home endpoint a duplicated final control point.  The old
            // equal-control cubic retained a large endpoint velocity, so the
            // last few percent collapsed a loose cloud into a glyph at once.
            // This curve carries current through the middle and arrives with
            // zero geometric velocity instead.
            const controlX = (cloudX - atxFrom * 0.0625 - atxTo * 0.3125) / 0.625
            const controlY = (cloudY - atyFrom * 0.0625 - atyTo * 0.3125) / 0.625
            const routeT = pT
            const routeInv = 1 - routeT
            const routeT2 = routeT * routeT
            const routeInv2 = routeInv * routeInv
            const fromWeight = routeInv2 * routeInv2
            const controlWeight = 4 * routeInv2 * routeInv * routeT
              + 6 * routeInv2 * routeT2
            const toWeight = 4 * routeInv * routeT2 * routeT
              + routeT2 * routeT2
            atx = atxFrom * fromWeight
              + controlX * controlWeight
              + atxTo * toWeight
            aty = atyFrom * fromWeight
              + controlY * controlWeight
              + atyTo * toWeight

            const routeDx = atxTo - atxFrom
            const routeDy = atyTo - atyFrom
            const invLength = 1 / Math.max(1, Math.hypot(routeDx, routeDy))
            const curl = Math.sin(routeT * Math.PI) * (p.hueSeed - 0.5) * 56
            atx -= routeDy * invLength * curl
            aty += routeDx * invLength * curl
          } else if (toEyeHandoff && eyeEntryDesign && eyeEntryDesign !== 'baseline') {
            const routeT = pT
            const routeInv = 1 - routeT
            const envelope = Math.sin(routeT * Math.PI)
            const sourceU = Math.max(0, Math.min(1, p.ltxFrom / Math.max(1, cf.width)))
            const sourceV = Math.max(0, Math.min(1, p.ltyFrom / Math.max(1, cf.height)))
            const lane = Math.sin(
              sourceU * Math.PI * 9.0 +
              sourceV * Math.PI * 4.0 +
              Math.floor(p.hueSeed * 6) * 0.42
            )

            if (eyeEntryDesign === 'unweave') {
              // Letter strokes loosen as neighbouring filaments. The motion
              // remains local first, then the eye reservoir catches them.
              atx = atxFrom + (atxTo - atxFrom) * routeT
              aty = atyFrom + (atyTo - atyFrom) * routeT
              atx += (lane * viewport.W * 0.032 + (sourceU - 0.5) * viewport.W * 0.018) * envelope
              aty += (lane * viewport.H * 0.060 - viewport.H * 0.022) * envelope
            } else if (eyeEntryDesign === 'solar-wind') {
              // One asymmetric current carries the released glyph material
              // above and to the right before it curls back into the eye.
              const controlX = viewport.W * (0.76 + (p.hueSeed - 0.5) * 0.12)
              const controlY = viewport.H * (0.17 + sourceV * 0.17 + lane * 0.025)
              atx = routeInv * routeInv * atxFrom +
                2 * routeInv * routeT * controlX + routeT * routeT * atxTo
              aty = routeInv * routeInv * atyFrom +
                2 * routeInv * routeT * controlY + routeT * routeT * atyTo
            } else if (eyeEntryDesign === 'afterimage') {
              // The geometry releases in two material populations. A narrow
              // displaced lane lets the old word leave a temporal imprint.
              atx = atxFrom + (atxTo - atxFrom) * routeT
              aty = atyFrom + (atyTo - atyFrom) * routeT
              atx += lane * viewport.W * 0.020 * envelope
              aty += (p.hueSeed - 0.5) * viewport.H * 0.050 * envelope
            } else if (eyeEntryDesign === 'wind-dissolve') {
              // Visible motion belongs to the wind, not to the eye target.
              // Once the particle is dark, it can quietly complete the
              // invisible handoff without drawing a converging cloud.
              const windT = smoothstep(0, 0.82, routeT)
              const windX = viewport.W * (0.13 + p.hueSeed * 0.22)
              const windY = viewport.H * (
                -0.035 + (sourceV - 0.5) * 0.12 + lane * 0.045
              )
              const flutter = Math.sin(routeT * Math.PI * 2.2 + p.hueSeed * 19) *
                viewport.H * 0.012 * envelope
              const blownX = atxFrom + windX * windT
              const blownY = atyFrom + windY * windT + flutter
              const hiddenHandoff = smoothstep(0.78, 1, routeT)
              atx = blownX + (atxTo - blownX) * hiddenHandoff
              aty = blownY + (atyTo - blownY) * hiddenHandoff
            } else {
              // Living Current starts as tissue unweaving and is then taken
              // over by a broad, light-bearing current. It is related to the
              // 04 -> 01 language without being a mechanical reverse.
              const controlX = viewport.W * (0.66 + sourceU * 0.16)
              const controlY = viewport.H * (0.22 + sourceV * 0.17 + lane * 0.020)
              atx = routeInv * routeInv * atxFrom +
                2 * routeInv * routeT * controlX + routeT * routeT * atxTo
              aty = routeInv * routeInv * atyFrom +
                2 * routeInv * routeT * controlY + routeT * routeT * atyTo
              const filamentLife = 1 - smoothstep(0.30, 0.72, routeT)
              atx += lane * viewport.W * 0.026 * envelope * filamentLife
              aty += lane * viewport.H * 0.052 * envelope * filamentLife
              const curl = (p.hueSeed - 0.5) * 44 * envelope
              const dx = atxTo - atxFrom
              const dy = atyTo - atyFrom
              const invLength = 1 / Math.max(1, Math.hypot(dx, dy))
              atx -= dy * invLength * curl
              aty += dx * invLength * curl
            }
          } else {
            atx = atxFrom + (atxTo - atxFrom) * pT
            aty = atyFrom + (atyTo - atyFrom) * pT
          }
        } else {
          atx = atxFrom
          aty = atyFrom
        }
        hasAbsTarget = true
      } else if (isButterfly) {
        // Intro and settled contexts are intentionally identical. The old
        // handoff evaluated the same geometry twice and then interpolated a
        // value with itself, doubling the butterfly's most expensive path
        // during the exact opening sequence users reported as stuttering.
        butterflyTarget(p, t, bfCtx, wingFrame)
        atx = wingFrame.x
        aty = wingFrame.y
        bfScale = wingFrame.scale

        if (butterflyParticleUnravel > 0.001) {
          // As a region loses light it also loses its rigid wing binding.
          // Wings open into the surrounding flow; antennae and junctions move
          // much less, while the spine only darkens in place.
          const loosen = butterflyParticleUnravel * butterflyScatterStrength
          const coherenceLoss = (isWing ? 0.72 : isAntenna ? 0.46 : 0.14) * loosen
          atx = p.x + (atx - p.x) * (1 - coherenceLoss)
          aty = p.y + (aty - p.y) * (1 - coherenceLoss)
          const spreadX = p.bSide * (22 + p.bU * 104) + (p.hueSeed - 0.5) * 52
          const spreadY = p.bV * 34 + p.introDepth * 26 - 16
          atx += spreadX * loosen
          aty += spreadY * loosen
        }
        hasAbsTarget = true
      }

      // Persistent title flow — keep the letter field alive during morphs.
      const breathPhase = p.hueSeed * 47.3
      const breathFx = 0.55 + p.hueSeed * 0.5
      const breathFy = 0.62 + (1 - p.hueSeed) * 0.5
      let breathX = 0
      let breathY = 0

      if (isTitle && cf && bindCur > 0.3) {
        const settle = (bindCur - 0.3) / 0.7
        const morphFlow = intro.active
          ? 1
          : inFlight
            ? 0.86 + 0.14 * smoothstep(0.32, 1, stage.transition)
            : 1
        // A desktop-sized drift is almost a full Fraunces stroke on a phone.
        // Keep the field alive, but preserve counters and serifs at small type.
        const breathAmplitude = compactViewport ? 0.68 : 2.6
        const amp = breathAmplitude * settle * morphFlow
        breathX = Math.sin(t * breathFx + breathPhase) * amp
        breathY = Math.cos(t * breathFy + breathPhase * 1.13) * amp
        atx += breathX
        aty += breathY
      }

      if (intro.active && (isTitle || isButterfly)) {
        const introScale = 1 + p.introDepth * 0.055 +
          Math.sin(t * 0.24 + p.hueSeed * 13.0) * 0.018
        const depth = Math.abs(p.introDepth)
        const drift = 12 + depth * 22
        const eddy = 5 + p.hueSeed * 9
        const latentX = viewport.W * 0.5 + (p.introX - viewport.W * 0.5) * introScale +
          Math.sin(t * 0.72 + p.hueSeed * 41.0) * drift +
          Math.sin(t * 1.15 + p.introDepth * 9.0 + p.hueSeed * 7.0) * eddy
        const latentY = viewport.H * 0.5 + (p.introY - viewport.H * 0.5) * introScale +
          Math.cos(t * 0.64 + p.hueSeed * 37.0) * drift +
          Math.cos(t * 1.02 + p.introDepth * 11.0 + p.hueSeed * 5.0) * eddy

        if (isTitle) {
          introTitleForm = hasAbsTarget
            ? introProgress(intro.elapsed, 0.52, 1.92, p.introDelay * 0.72)
            : 0
          atx = latentX + (atx - latentX) * introTitleForm
          aty = latentY + (aty - latentY) * introTitleForm
          const loose = Math.pow(1 - introTitleForm, 1.35) * 11.5
          const wakeable = smoothstep(1.35, 2.45, intro.elapsed)
          atx += (Math.sin(t * 1.18 + breathPhase) * 0.78 + Math.sin(t * 0.53 + p.hueSeed * 71.0) * 0.22) * loose
          aty += (Math.cos(t * 1.03 + breathPhase * 1.13) * 0.72 + Math.cos(t * 0.49 + p.hueSeed * 67.0) * 0.28) * loose
          atx += breathX * wakeable * 0.35
          aty += breathY * wakeable * 0.35
          hasAbsTarget = true
        } else {
          introButterflyForm = introProgress(intro.elapsed, 0.78, 1.72, p.introDelay * 0.82)
          atx = latentX + (atx - latentX) * introButterflyForm
          aty = latentY + (aty - latentY) * introButterflyForm
          bfScale = 1 + (bfScale - 1) * introButterflyForm
          hasAbsTarget = true
        }
      }

      const titleWakeGate = intro.active ? smoothstep(1.35, 2.50, intro.elapsed) : 1
      if (titleWakeGate > 0.02 && isTitle && cf) {
        const wakeRx = Math.min(390, Math.max(190, viewport.W * 0.22)) * butterflyScale
        const wakeRy = Math.min(168, Math.max(78, viewport.H * 0.125)) * butterflyScale
        const wakeDx = (p.x - butterflyCx) / wakeRx
        const wakeDy = (p.y - butterflyCy) / wakeRy
        const wakeD2 = wakeDx * wakeDx + wakeDy * wakeDy
        if (wakeD2 < 2.8) {
          const rawWake = Math.exp(-wakeD2 * 1.55)
          const flapGate = 0.72 + 0.28 * Math.abs(Math.sin(flapState.phi))
          titleWake = rawWake * flapGate * titleWakeGate
          const introLift = intro.active ? 1.25 : 1
          atx += -wakeDy * titleWake * 0.92 * introLift
          aty +=  wakeDx * titleWake * 0.58 * introLift
        }
      }

      // Forces, integrate, wrap (N9 fix: butterfly does not wrap).
      forceContext.atx = atx
      forceContext.aty = aty
      forceContext.hasAbsTarget = hasAbsTarget
      forceContext.fx = fx
      forceContext.fy = fy
      forceContext.bindCur = bindCur
      forceContext.inFlight = inFlight
      forceContext.flightEase = flightEase
      forceContext.observerWake = observerWake
      forceContext.observerSide = observerSide
      forceContext.observerUX = observerUX
      forceContext.observerUY = observerUY
      forceContext.observerNX = observerNX
      forceContext.observerNY = observerNY
      forceContext.W = viewport.W
      forceContext.H = viewport.H
      forceContext.windX = windX
      forceContext.windY = windY
      forceContext.timeScale = particleTimeScale
      applyParticleForces(p, forceContext)

      if (!intro.active && inFlight && isTitle && hasAbsTarget) {
        const follow = eyeToHomeRoute
          ? 0.028 + smoothstep(0.32, 1, pT) * 0.038
          : 0.012 + smoothstep(0.35, 1, pT) * 0.046
        const scaledFollow = 1 - Math.pow(1 - follow, particleTimeScale)
        p.x += (atx - p.x) * scaledFollow
        p.y += (aty - p.y) * scaledFollow
        const damp = Math.pow(1 - follow * 0.42, particleTimeScale)
        p.vx *= damp
        p.vy *= damp
      }

      if (intro.active && isTitle && hasAbsTarget) {
        const settlePull = smoothstep(2.22, 3.0, intro.elapsed) * 0.028
        if (settlePull > 0) {
          const scaledSettlePull = 1 - Math.pow(1 - settlePull, particleTimeScale)
          p.x += (atx - p.x) * scaledSettlePull
          p.y += (aty - p.y) * scaledSettlePull
          const damp = Math.pow(1 - settlePull * 0.45, particleTimeScale)
          p.vx *= damp
          p.vy *= damp
        }
      }
      // colour + render attributes
      // Spine near wing-attachment: lock palette toward rust/orange band
      // so the body→wing colour transition is continuous, not a hard
      // purple→orange cliff. Smoothstep keeps the falloff soft.
      let hueSeedEff = p.hueSeed
      if (isSpine) {
        const sV = p.bU * 2 - 1
        const sz = sV * SPINE_HALF
        const dF = Math.abs(sz - FW_ROOT_Z)
        const dH = Math.abs(sz - HW_ROOT_Z)
        const dMin = dF < dH ? dF : dH
        // smoothstep(edge1=0.04, edge0=0.020, dMin) — large when close.
        const tNear = Math.max(0, Math.min(1, (0.04 - dMin) / (0.04 - 0.020)))
        const sm = tNear * tNear * (3 - 2 * tNear)
        const hueScale = 1 - sm * (1 - 0.42)
        hueSeedEff = p.hueSeed * hueScale
      }
      const hue = pickHue(hueSeedEff)
      let r = hue[0], g = hue[1], b = hue[2]
      let energy = 0.4
      let drawSize = p.size
      let titleMaterial = 1
      if (isTitle) {
        if (intro.active) {
          const m = Math.max(introTitleForm, intro.titleMaterial * 0.72)
          titleMaterial = smoothstep(0.16, 1, m)
        } else {
          titleMaterial = titleTransportInk
        }
      }
      if (hasAbsTarget) {
        const ddx = atx - p.x
        const ddy = aty - p.y
        const d2 = ddx * ddx + ddy * ddy
        const closeness = Math.exp(-d2 * 0.0015)
        const driver = isButterfly ? 1 : bindCur
        energy = 0.42 + 0.58 * closeness * driver
        if (isTitle) {
          const focus = 0.82 + 0.18 * smoothstep(0.20, 0.96, closeness)
          const driverRamp = smoothstep(0.36, 1, driver)
          const ink = titleMaterial * driverRamp
          energy = Math.min(1.0, 0.38 + 0.42 * driver * focus + 0.13 * ink)
          drawSize = p.size * (1 + 0.050 * ink)
          titleMaterial = ink
        }
      }

      // Butterfly atmospheric perspective: depth scales size. Spine /
      // antenna get a boost so they read as structural anchors against
      // the faint wing haze.
      if (isButterfly) {
        drawSize *= bfScale
        if (isSpine) drawSize *= 1.10
        if (isAntenna) drawSize *= 1.25       // antennae more visible
        if (isJunction) drawSize *= 1.05       // junction halo: spine-like
      }

      // ---- Wing pattern (Monarch) ----
      let patternAlphaMul = 1
      if (isWing) {
        patternAttrs.r = r
        patternAttrs.g = g
        patternAttrs.b = b
        patternAttrs.drawSize = drawSize
        patternAttrs.patternAlphaMul = 1
        applyWingPattern(p, patternAttrs, PALETTE)
        r = patternAttrs.r
        g = patternAttrs.g
        b = patternAttrs.b
        drawSize = patternAttrs.drawSize
        patternAlphaMul = patternAttrs.patternAlphaMul
      }

      // In-flight energy boost — title only (butterfly has its own life)
      if (inFlight && isTitle) {
        const motion = pT * (1 - pT) * 4
        // On 04 -> 01, spatial compression already concentrates thousands
        // of additive samples into the glyph strokes. Keeping the generic
        // motion flare here made kinetic energy and optical density peak at
        // the same instant, which read as a one-frame exposure jump.
        const motionLift = eyeToHomeRoute
          ? motion * 0.07 * (1 - smoothstep(0.62, 0.90, stage.transition))
          : motion * 0.28
        energy = Math.min(1.0, energy + motionLift)
      }

      // A pointer pass leaves a short-lived material memory along the
      // directional seam. It is a wake, not a circular hover highlight.
      if (!debugFreeze && p.observerInk > 0.012 && !isButterfly) {
        const ink = Math.min(1, p.observerInk)
        const observerHue = PALETTE[p.hueSeed > 0.52 ? 4 : 1]
        const mix = ink * 0.13
        r += (observerHue[0] - r) * mix
        g += (observerHue[1] - g) * mix
        b += (observerHue[2] - b) * mix
        energy = Math.min(1, energy + ink * 0.075)
        drawSize *= 1 + ink * 0.045
      }

      if (isTitle && titleWake > 0.015) {
        const shimmer = Math.min(1, titleWake)
        const cool = PALETTE[4]
        const warm = PALETTE[1]
        const mix = 0.052 * shimmer
        const glint = 0.040 * shimmer * (0.5 + 0.5 * Math.sin(t * 5.0 + p.hueSeed * 19.0))
        const tr = cool[0] * 0.65 + warm[0] * 0.35
        const tg = cool[1] * 0.65 + warm[1] * 0.35
        const tb = cool[2] * 0.65 + warm[2] * 0.35
        r += (tr - r) * mix
        g += (tg - g) * mix
        b += (tb - b) * mix
        energy = Math.min(1.0, energy + shimmer * 0.065 + glint)
        drawSize *= 1 + shimmer * 0.035
      }

      if (isNoise && noiseWake > 0.02) {
        const gust = Math.min(1, noiseWake)
        const cool = PALETTE[5]
        const warm = PALETTE[1]
        const mix = 0.015 * gust
        const tr = cool[0] * 0.55 + warm[0] * 0.45
        const tg = cool[1] * 0.55 + warm[1] * 0.45
        const tb = cool[2] * 0.55 + warm[2] * 0.45
        r += (tr - r) * mix
        g += (tg - g) * mix
        b += (tb - b) * mix
        drawSize *= 1 + gust * 0.02
      }

      if (intro.active) {
        const latentHue = pickHue((p.hueSeed * 0.53 + 0.23) % 1)
        if (isTitle) {
          const m = Math.max(introTitleForm, intro.titleMaterial * 0.72)
          r = latentHue[0] + (r - latentHue[0]) * m
          g = latentHue[1] + (g - latentHue[1]) * m
          b = latentHue[2] + (b - latentHue[2]) * m
          energy *= 0.38 + 0.62 * m
          drawSize *= 0.60 + 0.40 * smoothstep(0.25, 1, m)
        } else if (isButterfly) {
          const m = Math.max(introButterflyForm, intro.butterflyMaterial * 0.76)
          r = latentHue[0] + (r - latentHue[0]) * m
          g = latentHue[1] + (g - latentHue[1]) * m
          b = latentHue[2] + (b - latentHue[2]) * m
          energy *= 0.38 + 0.62 * m
          drawSize *= 0.78 + 0.22 * m
        } else if (isNoise) {
          energy *= 0.82
        }
      }

      // Per-source alpha cap.
      let alphaCap: number
      if (isAntenna) alphaCap = 0.42
      else if (isSpine) alphaCap = 0.38
      else if (isJunction) alphaCap = 0.38
      else if (isButterfly) alphaCap = 0.34
      else if (isNoise) alphaCap = 0.22 + noiseWake * 0.01
      else if (isTitle) alphaCap = 0.78 + 0.15 * titleMaterial
      else alphaCap = 0.95

      let bindAlpha: number
      if (isButterfly) bindAlpha = 0.65 + 0.45 * bfScale
      else bindAlpha = 0.30 + bindCur * 0.70

      // Wing tip alpha falloff — outer 25% dissolves into air. Only
      // applied to wing particles; spine and antennae stay crisp.
      let tipFalloff = 1
      if (isWing && p.bU > 0.75) {
        const tt = (p.bU - 0.75) / 0.25
        tipFalloff = 1 - tt * tt * (3 - 2 * tt)
      }

      let alpha = Math.min(alphaCap, energy) * bindAlpha * tipFalloff * patternAlphaMul
      if (isNoise) {
        const stochasticLight = sampleStochasticLight(p)
        alpha *= stochasticLight
        if (collectVisualTelemetry) {
          telemetryNoiseCount += 1
          telemetryNoiseLightMass += stochasticLight
          if (p.ambientLightState === 1) telemetryNoiseLightCount += 1
        }
      }
      if (isButterfly && butterflyParticleFade > 0) {
        // Darken before disappearing instead of treating the butterfly as a
        // single opacity layer. Structural particles retain their diameter
        // longer, leaving a brief anatomical afterimage without a hard cut.
        const retainedLight = 1 - butterflyParticleFade
        const colorDim = 1 - butterflyParticleFade * 0.28
        r *= colorDim
        g *= colorDim
        b *= colorDim
        alpha *= retainedLight
        drawSize *= 1 - butterflyParticleFade * (isWing ? 0.30 : 0.14)
      }
      if (isTitle) {
        // The old About field is gone. On entry, every particle hands its
        // light to the eye along its own staggered transport phase; at rest
        // the original title pool is completely invisible. Reversing the
        // loop releases those particles from the same corneal footprint.
        if (toEyeHandoff) {
          if (!eyeEntryDesign || eyeEntryDesign === 'baseline') {
            alpha *= 1 - smoothstep(0.18, 0.92, pT)
          } else {
            const motionPulse = Math.sin(Math.min(1, pT) * Math.PI)
            let retainedLight = 1
            let colorMix = 0

            if (eyeEntryDesign === 'unweave') {
              retainedLight = 1 - smoothstep(0.30, 0.96, pT)
              colorMix = smoothstep(0.08, 0.82, pT) * 0.13
              drawSize *= 1 - pT * 0.28
            } else if (eyeEntryDesign === 'solar-wind') {
              retainedLight = 1 - smoothstep(0.12, 0.80, pT)
              colorMix = smoothstep(0.04, 0.72, pT) * 0.22
              drawSize *= 0.88 + motionPulse * 0.30 - pT * 0.16
            } else if (eyeEntryDesign === 'afterimage') {
              retainedLight = 1 - smoothstep(0.52, 0.99, pT)
              colorMix = smoothstep(0.18, 0.90, pT) * 0.30
              drawSize *= 1 + motionPulse * 0.10 - pT * 0.22
            } else if (eyeEntryDesign === 'wind-dissolve') {
              const erosion = smoothstep(0.04, 0.96, pT)
              const overlayInk = Math.max(0, 1 - stage.transition * 2)
              const particleSync = overlayInk * (0.88 + (1 - p.hueSeed) * 0.12)
              retainedLight = Math.max(
                Math.pow(1 - erosion, 1.08),
                particleSync,
              )
              colorMix = smoothstep(0.05, 0.74, pT) * 0.10
              // Size and emitted light decay independently for every sample.
              // A small residual radius avoids a hard sprite pop at the end.
              const erosionSize = 1 - erosion * 0.74
              const synchronizedSize = 0.34 + overlayInk * 0.30
              drawSize *= Math.max(erosionSize, synchronizedSize)
              const materialDim = 1 - erosion * 0.52
              r *= materialDim
              g *= materialDim
              b *= materialDim
              // Once the fixed eye cue arrives, the remainder must read as
              // air-borne residue rather than a second title over the eye.
              const postEyeDust = smoothstep(
                WIND_EYE_START,
                WIND_DISSOLVE_END,
                stage.transition,
              )
              retainedLight *= 1 - postEyeDust * 0.45
              drawSize *= 1 - postEyeDust * 0.30
            } else {
              retainedLight = 1 - smoothstep(0.26, 0.94, pT)
              colorMix = smoothstep(0.08, 0.86, pT) * 0.20
              drawSize *= 0.94 + motionPulse * 0.22 - pT * 0.18
            }

            const cool = PALETTE[p.hueSeed > 0.58 ? 4 : 5]
            const warm = PALETTE[p.hueSeed < 0.34 ? 0 : 3]
            const target = p.hueSeed > 0.46 ? cool : warm
            r += (target[0] - r) * colorMix
            g += (target[1] - g) * colorMix
            b += (target[2] - b) * colorMix
            alpha *= retainedLight
          }
        } else if (fromEyeHandoff) {
          // Keep the reservoir latent until particles have actually escaped
          // the corneal footprint. Brightening them at the start of the
          // reverse route produced a dense oval cloud behind the dissolving
          // pupil; the title now gains light only as its letter geometry
          // becomes legible.
          // A brief, faint wake is allowed while the reservoir breaks apart,
          // but the widest cloud fades away instead of becoming a held image.
          // Light returns only after particles have begun gathering as text.
          const disperseInk = smoothstep(0.18, 0.50, eyeReleaseT) *
            (1 - smoothstep(0.50, 0.96, eyeReleaseT)) * 0.13
          // Keep total luminous energy stable while the current compresses
          // into dense letter strokes. A route-wide exposure envelope owns
          // the large-scale brightness; the per-particle term only preserves
          // the staggered gathering texture. Both reach exactly 1 at commit,
          // so the settled Home field cannot pop brighter afterwards.
          const particleGather = smoothstep(0.44, 0.96, pT)
          const gatherExposure = smoothstep(0.66, 1, stage.transition)
          const gatherInk = gatherExposure * (0.28 + particleGather * 0.72)
          const homeRelease = Math.max(disperseInk, gatherInk)
          alpha *= inFlight ? homeRelease : 0
          const materialSettle = smoothstep(0.70, 1, stage.transition)
          drawSize *= 0.56 + materialSettle * 0.44
          if (inFlight && stage.dissolveDesign !== 'baseline') {
            const releasePulse = Math.sin(Math.min(1, eyeReleaseT) * Math.PI)
            const migration = smoothstep(0.10, 0.92, eyeReleaseT)
            const cool = PALETTE[p.hueSeed > 0.62 ? 4 : 5]
            const warm = PALETTE[p.hueSeed < 0.34 ? 0 : 3]
            const target = p.hueSeed > 0.48 ? cool : warm
            const colorMix = migration * (
              stage.dissolveDesign === 'afterimage' ? 0.30
                : stage.dissolveDesign === 'living-current' ? 0.22
                  : 0.16
            )
            r += (target[0] - r) * colorMix
            g += (target[1] - g) * colorMix
            b += (target[2] - b) * colorMix
            drawSize *= 1 + releasePulse * 0.20 - migration * 0.16
          }
        }
      }
      if (intro.active) {
        if (isTitle) {
          const titleInk = smoothstep(0.08, 1, introTitleForm)
          alpha *= 0.22 + titleInk * 0.78
        }
        else if (isButterfly) alpha *= 0.24 + introButterflyForm * 0.76
        else if (isNoise) alpha *= 0.86
      }
      if (!debugFreeze) {
        const foreground = 1 - entryProgress
        if (isButterfly) {
          alpha = Math.min(0.98, alpha * (0.78 + foreground * 0.90))
          drawSize *= 1 + foreground * 0.16

          if (cf && entryProgress > 0.001) {
            const padX = Math.min(120, Math.max(48, cf.width * 0.08))
            const padY = Math.min(92, Math.max(42, cf.height * 0.55))
            const left = fox - padX
            const right = fox + cf.width + padX
            const top = foy - padY
            const bottom = foy + cf.height + padY
            const dx = p.x < left ? left - p.x : (p.x > right ? p.x - right : 0)
            const dy = p.y < top ? top - p.y : (p.y > bottom ? p.y - bottom : 0)
            const dist = Math.hypot(dx, dy)
            const titleLayer = (1 - smoothstep(0, 135, dist)) * entryProgress
            alpha *= 1 - titleLayer * 0.62
            drawSize *= 1 - titleLayer * 0.18
          }

          if (compactViewport && cf && entryProgress > 0.5) {
            // The mobile reading surface occupies the middle of the stage.
            // Attenuate (rather than clip) a wing as it crosses that field;
            // the same particles recover their full light below the papers.
            const readDx = (p.x - viewport.W * 0.5) / (viewport.W * 0.72)
            const readDy = (p.y - (stage.cy + viewport.H * 0.18)) / (viewport.H * 0.32)
            const readingField = Math.exp(-(readDx * readDx + readDy * readDy) * 1.25)
            alpha *= 1 - readingField * 0.86
            drawSize *= 1 - readingField * 0.20
          }
        }
      }

      // Debug-freeze: hide title/noise pools, ignore atmospheric depth-alpha
      // attenuation on butterfly so silhouette is unambiguous.
      let outSize = drawSize * (isTitle ? titleParticleScale : particleVisualScale)
      if (!debugFreeze && compactViewport) {
        // Compact screens need less additive contribution per particle:
        // otherwise several samples land on the same physical pixel and the
        // coloured grain collapses into a white slab. Pool identity, palette
        // and motion are unchanged.
        if (isTitle) {
          alpha *= 0.48
        } else if (isButterfly) {
          alpha *= 0.82
        } else if (isNoise) {
          alpha *= 0.75
        }
      }
      if (debugFreeze) {
        if (!isButterfly) { alpha = 0; outSize = 0 }
        else { alpha = Math.min(0.98, (0.70 + 0.30 * energy) * patternAlphaMul * tipFalloff) }
      }

      let renderX = p.x
      let renderY = p.y
      if (!debugFreeze && !intro.active && isTitle && hasAbsTarget && inFlight) {
        const visualLock = smoothstep(0.26, 0.96, pT) * 0.54
        renderX = p.x + (atx - p.x) * visualLock
        renderY = p.y + (aty - p.y) * visualLock

        if (eyeToHomeRoute) {
          // Once captured, the glyph should still read as living material.
          // A coherent travelling phase moves across neighbouring destination
          // samples; it is render-only, so it does not destabilise the actual
          // settling positions or reintroduce a geometry snap at commit.
          const capture = smoothstep(0.62, 0.94, pT)
          const finalQuiet = 1 - smoothstep(0.975, 1, pT) * 0.42
          const compactFlowScale = compactViewport ? 0.64 : 1
          const glyphPhase = t * 2.15
            + p.ltxTo * 0.032
            + p.ltyTo * 0.018
            + p.hueSeed * 4.8
          const glyphCurrent = capture * finalQuiet * compactFlowScale
          renderX += Math.cos(glyphPhase) * (1.45 + p.hueSeed * 0.95) * glyphCurrent
          renderY += Math.sin(glyphPhase * 0.82 + p.hueSeed * 2.1) * 0.82 * glyphCurrent
        }
      }

      if (!debugFreeze && (isButterfly || isNoise)) {
        // Only the atmospheric pools receive the fine-grain treatment. The
        // title pool and the independent eye renderer remain bit-for-bit on
        // their authored material paths.
        outSize *= stage.ambientSizeScale
        const nearFieldShoulder = particleVisualScale * 1.18
        if (outSize > nearFieldShoulder) {
          outSize = nearFieldShoulder
            + (outSize - nearFieldShoulder) * stage.ambientLargeParticleRetention
        }
        // The feedback texture is shared by every pool, so changing its decay
        // would also alter text. Reducing only ambient write energy gives its
        // trail a shorter optical lifetime without touching title history.
        alpha *= stage.ambientTrailVisibility
      }

      data[o++] = renderX
      data[o++] = renderY
      // Noise light is intentionally allowed below the generic visibility
      // cutoff. Applying the old 0.02 gate to a continuous stochastic signal
      // converted soft fades into stationary on/off flashes.
      const visibilityCutoff = isNoise ? 0.003 : 0.02
      data[o++] = alpha < visibilityCutoff ? 0 : outSize * 5  // sprite radius
      data[o++] = r / 255
      data[o++] = g / 255
      data[o++] = b / 255
      data[o++] = alpha < visibilityCutoff ? 0 : alpha
    }

    const simulationCoreFinishedAt = performance.now()
    if (titleSimulationFinishedAt < 0) titleSimulationFinishedAt = simulationCoreFinishedAt
    if (deferredSimulationFinishedAt < 0) {
      deferredSimulationFinishedAt = simulationCoreFinishedAt
    }
    forceFullSimulation = false
    if (completedFullPass) {
      // Every cohort was advanced by the full pass. Reset all clocks and
      // restart from cohort zero; otherwise the next non-zero cohort would
      // consume a stale elapsed time and visibly jump after resize/rebuild.
      cohortLastUpdateAt.fill(frameNow)
      simulationCohort = 0
    } else {
      simulationCohort = (simulationCohort + 1) % simulationCohorts
    }

    if (collectVisualTelemetry && telemetryCanvas) {
      let sampleIndex = 0
      for (let i = 0; i < particles.length; i += telemetryStride) {
        const dataOffset = i * STRIDE
        const previousOffset = sampleIndex * 4
        const renderX = data[dataOffset]
        const renderY = data[dataOffset + 1]
        const size = data[dataOffset + 2]
        const alpha = data[dataOffset + 6]
        const previousX = telemetryPrevious[previousOffset]
        const previousY = telemetryPrevious[previousOffset + 1]
        const previousAlpha = telemetryPrevious[previousOffset + 3]
        if (telemetryPrimed && (alpha >= 0.02 || previousAlpha >= 0.02)) {
          const alphaWeight = (alpha + previousAlpha) * 0.5
          telemetryMotion += Math.hypot(renderX - previousX, renderY - previousY) *
            (1000 / telemetryDeltaMs) * alphaWeight
        }
        telemetryAlpha += alpha
        telemetrySize += alpha < 0.02 ? 0 : size
        telemetryPrevious[previousOffset] = renderX
        telemetryPrevious[previousOffset + 1] = renderY
        telemetryPrevious[previousOffset + 2] = size
        telemetryPrevious[previousOffset + 3] = alpha
        telemetryCount += 1
        sampleIndex += 1
      }
      const motionEnergy = telemetryMotion / telemetryCount
      const alphaMass = telemetryAlpha / telemetryCount
      const meanParticleSize = telemetrySize / telemetryCount
      runtimeFrameTelemetry.main.motionEnergy = motionEnergy
      runtimeFrameTelemetry.main.alphaMass = alphaMass
      runtimeFrameTelemetry.main.meanParticleSize = meanParticleSize
      if (frameNow - timingReportedAt >= 220) {
        telemetryCanvas.dataset.motionEnergy = motionEnergy.toFixed(4)
        telemetryCanvas.dataset.alphaMass = alphaMass.toFixed(4)
        telemetryCanvas.dataset.meanParticleSize = meanParticleSize.toFixed(4)
        telemetryCanvas.dataset.ambientSizeScale = stage.ambientSizeScale.toFixed(3)
        telemetryCanvas.dataset.ambientLargeParticleRetention =
          stage.ambientLargeParticleRetention.toFixed(3)
        telemetryCanvas.dataset.ambientTrailVisibility =
          stage.ambientTrailVisibility.toFixed(3)
        telemetryCanvas.dataset.noiseLightRatio = telemetryNoiseCount > 0
          ? (telemetryNoiseLightCount / telemetryNoiseCount).toFixed(3)
          : '0.000'
        telemetryCanvas.dataset.noiseMeanLight = telemetryNoiseCount > 0
          ? (telemetryNoiseLightMass / telemetryNoiseCount).toFixed(3)
          : '0.000'
      }
      telemetryPrimed = true
      telemetryLastAt = rafNow
    }
    const simulationFinishedAt = simulationCoreFinishedAt
    const titleSimulationMs = titleSimulationFinishedAt - simulationCoreStartedAt
    const deferredSimulationMs = deferredSimulationFinishedAt - titleSimulationFinishedAt
    const backgroundSimulationMs = simulationCoreFinishedAt - deferredSimulationFinishedAt
    // Model fixed title+noise work separately from deferred butterfly work.
    // Only the latter can be divided by the cohort count.
    const deferredFullCostSample = deferredSimulationMs * activeCohorts
    const continuousCostSample = titleSimulationMs + backgroundSimulationMs
    estimatedDeferredSimulationMs = estimatedDeferredSimulationMs === 0
      ? deferredFullCostSample
      : estimatedDeferredSimulationMs * 0.88 + deferredFullCostSample * 0.12
    estimatedContinuousSimulationMs = estimatedContinuousSimulationMs === 0
      ? continuousCostSample
      : estimatedContinuousSimulationMs * 0.88 + continuousCostSample * 0.12
    if (frameNow - lastCohortAdjustmentAt >= 480) {
      // Reserve part of the delivered RAF interval for React, the eye layer
      // and compositor submission. The controller can recover back toward
      // one cohort on lighter machines or lower-refresh displays.
      // The delivered interval can already contain missed display ticks. Use
      // the early lightweight probe when it found a faster native cadence so
      // the scheduler does not mistake 180 delivered fps for a 180 Hz panel
      // and settle into a self-fulfilling half-rate equilibrium on 360 Hz.
      const displayBudgetMs = getMeasuredRefreshBudget()
      cadenceScratch.set(cadenceWindow.subarray(0, cadenceSampleCount), 0)
      cadenceScratch.subarray(0, cadenceSampleCount).sort()
      // A rolling upper quartile follows sustained missed delivery while
      // ignoring isolated long frames (tab activation, GC, devtools capture).
      const deliveredCadenceMs = cadenceSampleCount > 0
        ? cadenceScratch[Math.floor((cadenceSampleCount - 1) * 0.75)]
        : deliveredFrameMs
      const targetFrameMs = displayBudgetMs
        ? Math.max(deliveredCadenceMs, displayBudgetMs)
        : deliveredCadenceMs
      const workBudgetMs = simulationWorkBudget(targetFrameMs)
      const maxCohorts = maximumSimulationCohorts(targetFrameMs)
      latestWorkBudgetMs = workBudgetMs
      latestMaxCohorts = maxCohorts
      const availableStructuralBudget = Math.max(
        0.1,
        workBudgetMs - estimatedContinuousSimulationMs,
      )
      const rawDesired = Math.max(1, Math.min(maxCohorts, Math.ceil(
        estimatedDeferredSimulationMs / availableStructuralBudget,
      )))
      const canChange = frameNow - lastCohortChangeAt >= 3200
      const currentScheduledCost = estimatedContinuousSimulationMs
        + estimatedDeferredSimulationMs / simulationCohorts
      const overloaded = currentScheduledCost > workBudgetMs * 1.10
      const comfortablyUnder = simulationCohorts > 1
        && estimatedContinuousSimulationMs
          + estimatedDeferredSimulationMs / (simulationCohorts - 1) < workBudgetMs * 0.72
      const desiredCohorts = canChange && simulationCohorts > maxCohorts
        ? maxCohorts
        : canChange && overloaded
        ? Math.max(simulationCohorts, rawDesired)
        : canChange && comfortablyUnder
          ? simulationCohorts - 1
          : simulationCohorts
      if (desiredCohorts !== simulationCohorts) {
        simulationCohorts = desiredCohorts
        simulationCohort %= simulationCohorts
        cohortLastUpdateAt.fill(frameNow)
        lastCohortChangeAt = frameNow
        if (collectVisualTelemetry && telemetryCanvas) {
          telemetryCanvas.dataset.cohortChanges = String(
            Number(telemetryCanvas.dataset.cohortChanges ?? 0) + 1,
          )
        }
      }
      lastCohortAdjustmentAt = frameNow
    }

    // ===== DRAW INTO FBO_A =====
    gpuTimer?.begin()
    gl.bindFramebuffer(gl.FRAMEBUFFER, viewport.fboA.fbo)
    gl.viewport(0, 0, viewport.pixW, viewport.pixH)

    // 1. blit b → a with multiplicative fade
    gl.useProgram(glState.progFade)
    gl.bindBuffer(gl.ARRAY_BUFFER, glState.quadBuf)
    gl.enableVertexAttribArray(glState.aQuadFade)
    gl.vertexAttribPointer(glState.aQuadFade, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, viewport.fboB.tex)
    gl.uniform1i(glState.uPrev, 0)
    // In-flight: cloud has clear motion vectors, so we relax fade a
    // touch to let the trails draw the particle paths.
    // Idle: tighter fade so converged characters stay crisp.
    const eyeEntryTrailFade = eyeEntryDesign === 'afterimage'
      ? 0.018
      : eyeEntryDesign === 'wind-dissolve'
        ? 0.12
      : eyeEntryDesign === 'solar-wind'
        ? 0.082
        : eyeEntryDesign === 'living-current'
          ? 0.052
          : 0.06
    const inFlightFade = inFlight ? eyeEntryTrailFade : 0
    const introFade = intro.active ? 0.025 : 0
    // A compact display accumulates the same additive light in far fewer
    // pixels. Let trails clear a touch sooner so letters stay granular
    // instead of becoming white slabs; desktop material is unchanged.
    const compactFade = compactViewport ? 0.04 : 0
    const baseFadeMul = debugFreeze
      ? 0
      : Math.max(0.40, 0.88 - inFlightFade - introFade - compactFade)
    const fadeMul = debugFreeze
      ? 0
      : cadenceCorrectedFeedbackFade(baseFadeMul, deliveredFrameMs)
    gl.uniform1f(glState.uFade, fadeMul)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gpuTimer?.end()

    // 2. draw particles on top, additively
    gl.useProgram(glState.progParticle)
    gl.bindBuffer(gl.ARRAY_BUFFER, glState.particleBuf)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(glState.aPos)
    gl.vertexAttribPointer(glState.aPos, 2, gl.FLOAT, false, STRIDE * 4, 0)
    gl.enableVertexAttribArray(glState.aSize)
    gl.vertexAttribPointer(glState.aSize, 1, gl.FLOAT, false, STRIDE * 4, 8)
    gl.enableVertexAttribArray(glState.aColor)
    gl.vertexAttribPointer(glState.aColor, 4, gl.FLOAT, false, STRIDE * 4, 12)
    gl.uniform2f(glState.uViewport, viewport.W, viewport.H)
    gl.uniform1f(glState.uDprP, viewport.dpr)
    // A tighter compact kernel prevents adjacent glyph particles from
    // blending into a soft strip after feedback accumulation.
    gl.uniform1f(glState.uEdgePower, compactViewport ? 2.55 : 1.7)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.drawArrays(gl.POINTS, 0, particles.length)

    // ===== PRESENT FBO_A → SCREEN =====
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, viewport.pixW, viewport.pixH)
    gl.useProgram(glState.progPresent)
    gl.bindBuffer(gl.ARRAY_BUFFER, glState.quadBuf)
    gl.enableVertexAttribArray(glState.aQuadPresent)
    gl.vertexAttribPointer(glState.aQuadPresent, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, viewport.fboA.tex)
    gl.uniform1i(glState.uPresTex, 0)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // ===== SWAP =====
    const tmp = viewport.fboA
    viewport.fboA = viewport.fboB
    viewport.fboB = tmp

    const cpuFrameFinishedAt = performance.now()
    if (collectVisualTelemetry) {
      runtimeFrameTelemetry.main.sampledAt = frameNow
      runtimeFrameTelemetry.main.simulationMs = simulationCoreFinishedAt - simulationCoreStartedAt
      runtimeFrameTelemetry.main.submitMs = cpuFrameFinishedAt - simulationFinishedAt
      runtimeFrameTelemetry.main.gpuMs = gpuTimer?.latestMs ?? -1
      runtimeFrameTelemetry.main.frameCpuMs = cpuFrameFinishedAt - cpuFrameStartedAt
      runtimeFrameTelemetry.main.cohorts = simulationCohorts
      runtimeFrameTelemetry.main.maxCohorts = latestMaxCohorts
      runtimeFrameTelemetry.main.fullSimulationEstimateMs =
        estimatedDeferredSimulationMs + estimatedContinuousSimulationMs
      runtimeFrameTelemetry.main.workBudgetMs = latestWorkBudgetMs
      runtimeFrameTelemetry.main.feedbackFade = fadeMul
    }

    if (collectVisualTelemetry && telemetryCanvas && frameNow - timingReportedAt >= 220) {
      telemetryCanvas.dataset.simulationMs = (
        simulationCoreFinishedAt - simulationCoreStartedAt
      ).toFixed(2)
      telemetryCanvas.dataset.gpuSubmitMs = (cpuFrameFinishedAt - simulationFinishedAt).toFixed(2)
      telemetryCanvas.dataset.frameCpuMs = (cpuFrameFinishedAt - cpuFrameStartedAt).toFixed(2)
      telemetryCanvas.dataset.simulationCohorts = String(simulationCohorts)
      timingReportedAt = frameNow
    }

    raf = requestAnimationFrame(render)
  }

  return {
    prepareTransition(field) {
      // A plan is valid only after the current field has been assigned and
      // while no transition is mutating the From coordinates.
      if (!stage.currentField || stage.nextField || lastCurrentField !== stage.currentField) return false
      if (preparedFromField !== stage.currentField) {
        preparedFromField = stage.currentField
        preparedPlans.clear()
        pendingPlans.clear()
        planGeneration += 1
      }
      if (preparedPlans.has(field) || pendingPlans.has(field)) return true
      const startedAt = performance.now()
      const sourceField = stage.currentField
      const generation = planGeneration
      pendingPlans.add(field)
      void titlePlanCompiler.compile(particles, titleIdx, field).then((plan) => {
        pendingPlans.delete(field)
        if (
          generation !== planGeneration
          || stage.currentField !== sourceField
          || stage.nextField !== null
        ) return
        preparedPlans.set(field, plan)
        if (collectVisualTelemetry && telemetryCanvas) {
          telemetryCanvas.dataset.transportPlan = 'worker-ready'
          telemetryCanvas.dataset.transportPrepareMs = (performance.now() - startedAt).toFixed(2)
        }
      }).catch(() => {
        pendingPlans.delete(field)
        if (collectVisualTelemetry && telemetryCanvas) {
          telemetryCanvas.dataset.transportPlan = 'worker-failed'
        }
      })
      if (collectVisualTelemetry && telemetryCanvas) {
        telemetryCanvas.dataset.transportCaptureMs = (performance.now() - startedAt).toFixed(2)
      }
      return true
    },
    start() {
      if (running) return
      running = true
      lastFrameAt = performance.now()
      cohortLastUpdateAt.fill(lastFrameAt)
      raf = requestAnimationFrame(render)
    },
    stop() {
      running = false
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    dispose() {
      running = false
      gpuTimer?.dispose()
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      titlePlanCompiler.dispose()
      preparedPlans.clear()
      pendingPlans.clear()
    },
    isRunning() { return running }
  }
}

// Re-export makeFbo/destroyFbo to keep particles.ts imports minimal.
export { makeFbo, destroyFbo }
