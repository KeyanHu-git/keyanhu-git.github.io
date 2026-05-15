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
import { COUNT, STRIDE } from '../core/constants'
import { PALETTE, pickHue } from '../pools/palette'
import {
  assignFromRandom, assignToOptimal, commitArrival
} from '../pools/titleField'
import { applyParticleForces } from './forces'
import { runInteractions } from './interactions'
import { flapState, updateFlapPhase } from '../motion/flap'
import { bodyPose, updateBodyPose } from '../motion/pose'
import { butterflyTarget, type ButterflyContext, type ButterflyOut } from '../butterfly/target'
import { applyWingPattern, type PatternDrawAttrs } from '../butterfly/pattern'
import { SPINE_HALF, FW_ROOT_Z, HW_ROOT_Z } from '../butterfly/constants'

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
  mouse: { x: number; y: number }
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
}

export interface RenderLoopHandle {
  start(): void
  stop(): void
  isRunning(): boolean
}

export function createRenderLoop(deps: RenderLoopDeps): RenderLoopHandle {
  const { glState, particles, titleIdx, stage, trajectory, debugFreeze, mouse, viewport } = deps
  const { gl } = glState

  let raf = 0
  let running = false
  const t0 = performance.now()

  const data = new Float32Array(COUNT * STRIDE)

  let bindCur = 0
  let lastCurrentField: TargetField | null = null
  let lastNextField: TargetField | null = null

  const flow = (x: number, y: number, t: number): [number, number] => {
    const a = 0.0035
    return [
      Math.sin(y * a + t * 0.4) - Math.cos(x * 0.0026 + t * 0.3) * 0.6,
      -Math.cos(x * a + t * 0.35) + Math.sin(y * 0.0026 + t * 0.32) * 0.6
    ]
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
    scatterEnabled: !debugFreeze
  }
  const patternAttrs: PatternDrawAttrs = {
    r: 0, g: 0, b: 0, drawSize: 0, patternAlphaMul: 1
  }

  const render = () => {
    if (!running) return
    const t = (performance.now() - t0) / 1000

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
    }
    // (b) nextField identity changed
    if (stage.nextField !== lastNextField) {
      if (stage.nextField !== null) {
        assignToOptimal(particles, titleIdx, stage.nextField)
      }
      lastNextField = stage.nextField
    }

    // bind decay (gentle smoothing only — nothing crashes any more)
    const bindSmooth = stage.bind < bindCur ? 0.14 : 0.07
    bindCur += (stage.bind - bindCur) * bindSmooth

    const cf = stage.currentField
    const nf = stage.nextField
    const fox = cf ? stage.cx - cf.width / 2 : 0
    const foy = cf ? stage.cy - cf.height / 2 : 0
    const foxNext = nf ? stage.cx - nf.width / 2 : fox
    const foyNext = nf ? stage.cy - nf.height / 2 : foy
    const inFlight = nf !== null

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

    // Cross-pool interactions (currently no-op; extension hook).
    runInteractions(particles, t)

    // ===== SIM + WRITE BUFFER =====
    let o = 0
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]
      const [fx, fy] = flow(p.x, p.y, t)

      // per-particle transition phase: each particle starts late by
      // startDelay (in normalised progress units), so the cloud arrives
      // as a wave rather than a synchronous snap.
      let pT = 0
      if (inFlight) {
        const span = 1 - p.startDelay
        pT = Math.max(0, Math.min(1, (stage.transition - p.startDelay) / span))
        pT = easeInOutCubic(pT)
      }

      const isTitle     = p.src === 'title'
      const isButterfly = p.src === 'butterfly'
      const isNoise     = p.src === 'noise'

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
        atx = atxFrom + (atxTo - atxFrom) * pT
        aty = atyFrom + (atyTo - atyFrom) * pT
        hasAbsTarget = true
      } else if (isButterfly) {
        butterflyTarget(p, t, bfCtx, wingFrame)
        atx = wingFrame.x
        aty = wingFrame.y
        bfScale = wingFrame.scale
        hasAbsTarget = true
      }

      // Settled breathing — micro organic drift after title particles land
      if (isTitle && cf && bindCur > 0.3 && pT < 0.05) {
        const phase = p.hueSeed * 47.3
        const fx2 = 0.55 + p.hueSeed * 0.5
        const fy2 = 0.62 + (1 - p.hueSeed) * 0.5
        const settle = (bindCur - 0.3) / 0.7
        const amp = 2.6 * settle
        atx += Math.sin(t * fx2 + phase)        * amp
        aty += Math.cos(t * fy2 + phase * 1.13) * amp
      }

      // Forces, integrate, wrap (N9 fix: butterfly does not wrap).
      applyParticleForces(p, {
        atx, aty, hasAbsTarget,
        fx, fy,
        bindCur, inFlight,
        mouseX: mouse.x, mouseY: mouse.y,
        W: viewport.W, H: viewport.H
      })

      const isSpine    = isButterfly && p.bKind === 1
      const isAntenna  = isButterfly && p.bKind === 2
      const isWing     = isButterfly && p.bKind === 0
      const isJunction = isButterfly && p.bKind === 3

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
      if (hasAbsTarget) {
        const ddx = atx - p.x
        const ddy = aty - p.y
        const d2 = ddx * ddx + ddy * ddy
        const closeness = Math.exp(-d2 * 0.0015)
        const driver = isButterfly ? 1 : bindCur
        energy = 0.42 + 0.62 * closeness * driver
        if (isTitle && closeness > 0.8 && driver > 0.85) drawSize = p.size * 1.25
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
        energy = Math.min(1.0, energy + motion * 0.28)
      }

      // Per-source alpha cap.
      let alphaCap: number
      if (isAntenna) alphaCap = 0.42
      else if (isSpine) alphaCap = 0.38
      else if (isJunction) alphaCap = 0.38
      else if (isButterfly) alphaCap = 0.34
      else if (isNoise) alphaCap = 0.22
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

      // Debug-freeze: hide title/noise pools, ignore atmospheric depth-alpha
      // attenuation on butterfly so silhouette is unambiguous.
      let outSize = drawSize
      if (debugFreeze) {
        if (!isButterfly) { alpha = 0; outSize = 0 }
        else { alpha = Math.min(0.98, (0.70 + 0.30 * energy) * patternAlphaMul * tipFalloff) }
      }

      data[o++] = p.x
      data[o++] = p.y
      data[o++] = alpha < 0.02 ? 0 : outSize * 5  // sprite radius
      data[o++] = r / 255
      data[o++] = g / 255
      data[o++] = b / 255
      data[o++] = alpha < 0.02 ? 0 : alpha
    }

    // ===== DRAW INTO FBO_A =====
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
    const inFlightFade = inFlight ? 0.06 : 0
    const fadeMul = debugFreeze ? 0 : Math.max(0.40, 0.88 - inFlightFade)
    gl.uniform1f(glState.uFade, fadeMul)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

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
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.drawArrays(gl.POINTS, 0, COUNT)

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

    raf = requestAnimationFrame(render)
  }

  return {
    start() {
      if (running) return
      running = true
      raf = requestAnimationFrame(render)
    },
    stop() {
      running = false
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    isRunning() { return running }
  }
}

// Re-export makeFbo/destroyFbo to keep particles.ts imports minimal.
export { makeFbo, destroyFbo }
