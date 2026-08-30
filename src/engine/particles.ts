/**
 * Particle transport engine — thin entry point.
 *
 *   "Generation is distribution transfer."
 *
 * This module wires together the per-feature submodules (pools, render,
 * motion, butterfly geometry, GPU infrastructure) into a single
 * exported `initParticles(canvas)`. No business logic lives here; the
 * loop, force model, and geometry all live under ./{render,motion,butterfly}.
 *
 * Trails come from a feedback loop: two framebuffers ping-pong each
 * frame (handled inside render/loop.ts). We multiplicatively fade the
 * previous frame, draw new particles on top, and present.
 */

import { VS_PARTICLE, FS_PARTICLE, VS_QUAD, FS_FADE, FS_PRESENT } from './gpu/shaders'
import { makeFbo, destroyFbo } from './gpu/fbo'
import { compile, link } from './gpu/program'
import type { ParticleStage, ParticleHandle } from './core/types'
import { STRIDE, particleCountForViewport } from './core/constants'
import { readDebugFreeze } from './debug/freeze'
import { OrbitalTrajectory } from './motion/trajectory'
import { allocateParticles } from './pools/init'
import { buildTitleIdx } from './pools/titleField'
import { createRenderLoop, type RenderLoopGL } from './render/loop'

export type { ParticleStage, ParticleHandle }

function renderDprForViewport(width: number, height: number): number {
  const compact = Math.min(width, height) < 600
  const deviceDpr = window.devicePixelRatio || 1
  // A DPR-1 compact canvas turns sub-pixel particles into a visible lattice.
  // Supersample the compact field even inside the DPR-1 mobile lab, while a
  // real DPR-2/3 phone is capped at 2x to protect frame time and FBO memory.
  return compact ? Math.min(2, Math.max(deviceDpr, 1.75)) : Math.min(deviceDpr, 2)
}

export function initParticles(
  canvas: HTMLCanvasElement,
  options: { noiseCountMultiplier?: number } = {},
): ParticleHandle {
  const debugFreeze = readDebugFreeze()
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance'
  }) as WebGLRenderingContext | null

  if (!gl) {
    canvas.style.background = '#020207'
    return {
      setStage() {},
      prepareTransition() { return false },
      setActive() {},
      resetHistory() {},
      dispose() {},
    }
  }

  const progParticle = link(gl,
    compile(gl, VS_PARTICLE, gl.VERTEX_SHADER),
    compile(gl, FS_PARTICLE, gl.FRAGMENT_SHADER)
  )
  const progFade = link(gl,
    compile(gl, VS_QUAD, gl.VERTEX_SHADER),
    compile(gl, FS_FADE, gl.FRAGMENT_SHADER)
  )
  const progPresent = link(gl,
    compile(gl, VS_QUAD, gl.VERTEX_SHADER),
    compile(gl, FS_PRESENT, gl.FRAGMENT_SHADER)
  )

  const glState: RenderLoopGL = {
    gl,
    progParticle, progFade, progPresent,
    aPos:        gl.getAttribLocation(progParticle, 'a_pos'),
    aSize:       gl.getAttribLocation(progParticle, 'a_size'),
    aColor:      gl.getAttribLocation(progParticle, 'a_color'),
    uViewport:   gl.getUniformLocation(progParticle, 'u_viewport'),
    uDprP:       gl.getUniformLocation(progParticle, 'u_dpr'),
    uEdgePower:  gl.getUniformLocation(progParticle, 'u_edge_power'),
    aQuadFade:   gl.getAttribLocation(progFade, 'a_pos'),
    uPrev:       gl.getUniformLocation(progFade, 'u_prev'),
    uFade:       gl.getUniformLocation(progFade, 'u_fade'),
    aQuadPresent: gl.getAttribLocation(progPresent, 'a_pos'),
    uPresTex:    gl.getUniformLocation(progPresent, 'u_tex'),
    particleBuf: gl.createBuffer()!,
    quadBuf:     gl.createBuffer()!,
  }

  const initialW = window.innerWidth
  const initialH = window.innerHeight
  const particleCount = particleCountForViewport(initialW, initialH)
  const particles = allocateParticles(
    initialW,
    initialH,
    particleCount,
    options.noiseCountMultiplier ?? 1,
  )
  const noiseParticleCount = particles.reduce(
    (sum, particle) => sum + (particle.src === 'noise' ? 1 : 0),
    0,
  )
  canvas.dataset.mainParticleCount = String(particles.length)
  canvas.dataset.noiseParticleCount = String(noiseParticleCount)

  // Static fullscreen triangle for fade + present passes.
  gl.bindBuffer(gl.ARRAY_BUFFER, glState.quadBuf)
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  // Pre-size the particle buffer (loop refills with bufferData per frame).
  gl.bindBuffer(gl.ARRAY_BUFFER, glState.particleBuf)
  gl.bufferData(gl.ARRAY_BUFFER, particles.length * STRIDE * 4, gl.DYNAMIC_DRAW)

  const dpr = renderDprForViewport(initialW, initialH)
  const viewport = {
    W: initialW,
    H: initialH,
    pixW: Math.max(1, Math.floor(initialW * dpr)),
    pixH: Math.max(1, Math.floor(initialH * dpr)),
    dpr,
    fboA: makeFbo(gl, 1, 1),
    fboB: makeFbo(gl, 1, 1),
  }
  canvas.width = viewport.pixW
  canvas.height = viewport.pixH
  canvas.dataset.renderDpr = viewport.dpr.toFixed(2)
  canvas.style.width = viewport.W + 'px'
  canvas.style.height = viewport.H + 'px'

  destroyFbo(gl, viewport.fboA); destroyFbo(gl, viewport.fboB)
  viewport.fboA = makeFbo(gl, viewport.pixW, viewport.pixH)
  viewport.fboB = makeFbo(gl, viewport.pixW, viewport.pixH)

  const resetHistory = () => {
    // The feedback loop ping-pongs between both textures. Clearing only one
    // lets the previous title return on the next frame, so reset them together.
    for (const f of [viewport.fboA, viewport.fboB]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo)
      if (debugFreeze) gl.clearColor(0, 0, 0, 1)
      else gl.clearColor(2 / 255, 2 / 255, 7 / 255, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  resetHistory()

  const stage: ParticleStage = {
    cx: viewport.W / 2,
    cy: viewport.H * 0.42,
    bind: 0,
    currentField: null,
    nextField: null,
    transition: 0,
    entryProgress: debugFreeze ? 1 : 0,
    dissolveDesign: 'living-current',
    eyeEntryDesign: null,
    ambientSizeScale: 1,
    ambientLargeParticleRetention: 1,
    ambientTrailVisibility: 1,
  }

  const titleIdx = buildTitleIdx(particles)

  const trajectory = new OrbitalTrajectory()

  const mouse = {
    x: -1e6,
    y: -1e6,
    vx: 0,
    vy: 0,
    lastMove: -1e6
  }

  // Resize is coalesced into the render frame (see syncViewport below):
  // the observer only records the latest size; the actual GPU work happens
  // once per painted frame, in lockstep with the draw.
  let pendingSize: { w: number; h: number } | null = null

  const applyResize = (w: number, h: number) => {
    const prevW = Math.max(1, viewport.W)
    const prevH = Math.max(1, viewport.H)
    const nextDpr = renderDprForViewport(w, h)
    const pixW = Math.max(1, Math.floor(w * nextDpr))
    const pixH = Math.max(1, Math.floor(h * nextDpr))
    // Nothing actually changed — skip the GPU churn entirely.
    if (pixW === viewport.pixW && pixH === viewport.pixH && nextDpr === viewport.dpr) return

    viewport.W = w
    viewport.H = h
    viewport.dpr = nextDpr
    viewport.pixW = pixW
    viewport.pixH = pixH
    canvas.width = pixW
    canvas.height = pixH
    canvas.dataset.renderDpr = nextDpr.toFixed(2)
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'

    // Reallocate at the new size without resampling the previous feedback
    // texture. Repeatedly stretching that texture during a live window drag
    // compounds old glyph silhouettes into horizontal bands. Particle state
    // is preserved below, and this same RAF paints it immediately, so clearing
    // feedback here does not introduce an exposed blank frame.
    const newA = makeFbo(gl, pixW, pixH)
    const newB = makeFbo(gl, pixW, pixH)
    destroyFbo(gl, viewport.fboA); destroyFbo(gl, viewport.fboB)
    viewport.fboA = newA
    viewport.fboB = newB
    resetHistory()

    const sx = w / prevW
    const sy = h / prevH
    // Target coordinates, field bounds and per-particle assignments are one
    // coordinate system. Scale the active fields atomically; updating only
    // the assignments leaves the centring origin at the old width, while
    // freezing only the assignments creates a large corrective flight when
    // the freshly rasterised field arrives after the resize debounce.
    const activeFields = new Set(
      [stage.currentField, stage.nextField].filter(
        (field): field is NonNullable<typeof field> => field !== null,
      ),
    )
    for (const field of activeFields) {
      field.width *= sx
      field.height *= sy
      for (let i = 0; i < field.points.length; i += 2) {
        field.points[i] *= sx
        field.points[i + 1] *= sy
      }
    }
    for (const p of particles) {
      p.x *= sx
      p.y *= sy
      p.vx *= sx
      p.vy *= sy
      // Preserve the same latent anchor instead of drawing a new random one
      // for every intermediate drag width. Re-rolling these points injects a
      // fresh long-distance force on each frame and turns ambient particles
      // into resize streaks.
      p.hx *= sx
      p.hy *= sy
      p.introX *= sx
      p.introY *= sy
      p.ltxFrom *= sx
      p.ltyFrom *= sy
      p.ltxTo *= sx
      p.ltyTo *= sy
      if (p.src === 'title') {
        // Continuous resize can otherwise preserve a large corrective
        // velocity after the pointer stops, causing serif fragments to
        // overshoot the viewport before the new field settles.
        p.vx *= 0.35
        p.vy *= 0.35
      }
    }
  }

  const syncViewport = () => {
    if (!pendingSize) return
    const { w, h } = pendingSize
    pendingSize = null
    applyResize(w, h)
  }

  const ro = new ResizeObserver(() => {
    pendingSize = { w: window.innerWidth, h: window.innerHeight }
  })
  ro.observe(document.documentElement)

  const onMove = (e: MouseEvent) => {
    const now = performance.now()
    if (mouse.x > -1e5) {
      mouse.vx = mouse.vx * 0.56 + (e.clientX - mouse.x) * 0.44
      mouse.vy = mouse.vy * 0.56 + (e.clientY - mouse.y) * 0.44
    }
    mouse.x = e.clientX
    mouse.y = e.clientY
    mouse.lastMove = now
  }
  const onLeave = () => {
    mouse.x = -1e6
    mouse.y = -1e6
    mouse.vx = 0
    mouse.vy = 0
    mouse.lastMove = -1e6
  }
  window.addEventListener('mousemove', onMove, { passive: true })
  window.addEventListener('mouseleave', onLeave, { passive: true })

  const loop = createRenderLoop({
    glState,
    particles,
    titleIdx,
    stage,
    trajectory,
    debugFreeze,
    mouse,
    viewport,
    syncViewport,
    telemetryCanvas: canvas,
  })
  loop.start()

  return {
    prepareTransition(field) {
      return loop.prepareTransition(field)
    },
    setStage(s) {
      if (s.cx !== undefined) stage.cx = s.cx
      if (s.cy !== undefined) stage.cy = s.cy
      if (s.bind !== undefined) stage.bind = s.bind
      if (s.transition !== undefined) stage.transition = s.transition
      if (s.entryProgress !== undefined) stage.entryProgress = s.entryProgress
      if (s.dissolveDesign !== undefined) stage.dissolveDesign = s.dissolveDesign
      if (s.eyeEntryDesign !== undefined) stage.eyeEntryDesign = s.eyeEntryDesign
      if (s.ambientSizeScale !== undefined) stage.ambientSizeScale = s.ambientSizeScale
      if (s.ambientLargeParticleRetention !== undefined) {
        stage.ambientLargeParticleRetention = s.ambientLargeParticleRetention
      }
      if (s.ambientTrailVisibility !== undefined) {
        stage.ambientTrailVisibility = s.ambientTrailVisibility
      }
      if (s.currentField !== undefined) stage.currentField = s.currentField
      if (s.nextField !== undefined) stage.nextField = s.nextField
    },
    setActive(active) {
      if (active && !loop.isRunning()) loop.start()
      else if (!active && loop.isRunning()) loop.stop()
    },
    resetHistory,
    dispose() {
      loop.dispose()
      ro.disconnect()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseleave', onLeave)
      destroyFbo(gl, viewport.fboA); destroyFbo(gl, viewport.fboB)
      gl.deleteProgram(progParticle)
      gl.deleteProgram(progFade)
      gl.deleteProgram(progPresent)
      gl.deleteBuffer(glState.particleBuf)
      gl.deleteBuffer(glState.quadBuf)
    }
  }
}
