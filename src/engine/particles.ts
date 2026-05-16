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
import { COUNT, STRIDE } from './core/constants'
import { readDebugFreeze } from './debug/freeze'
import { OrbitalTrajectory } from './motion/trajectory'
import { allocateParticles } from './pools/init'
import { buildTitleIdx } from './pools/titleField'
import { createRenderLoop, type RenderLoopGL } from './render/loop'

export type { ParticleStage, ParticleHandle }

export function initParticles(canvas: HTMLCanvasElement): ParticleHandle {
  const debugFreeze = readDebugFreeze()
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance'
  }) as WebGLRenderingContext | null

  if (!gl) {
    canvas.style.background =
      'radial-gradient(ellipse at 50% 35%, #0c0c22 0%, #060616 55%, #030210 100%)'
    return { setStage() {}, setActive() {}, dispose() {} }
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
    aQuadFade:   gl.getAttribLocation(progFade, 'a_pos'),
    uPrev:       gl.getUniformLocation(progFade, 'u_prev'),
    uFade:       gl.getUniformLocation(progFade, 'u_fade'),
    aQuadPresent: gl.getAttribLocation(progPresent, 'a_pos'),
    uPresTex:    gl.getUniformLocation(progPresent, 'u_tex'),
    particleBuf: gl.createBuffer()!,
    quadBuf:     gl.createBuffer()!,
  }

  // Static fullscreen triangle for fade + present passes.
  gl.bindBuffer(gl.ARRAY_BUFFER, glState.quadBuf)
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  // Pre-size the particle buffer (loop refills with bufferData per frame).
  gl.bindBuffer(gl.ARRAY_BUFFER, glState.particleBuf)
  gl.bufferData(gl.ARRAY_BUFFER, COUNT * STRIDE * 4, gl.DYNAMIC_DRAW)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const viewport = {
    W: window.innerWidth,
    H: window.innerHeight,
    pixW: Math.max(1, Math.floor(window.innerWidth * dpr)),
    pixH: Math.max(1, Math.floor(window.innerHeight * dpr)),
    dpr,
    fboA: makeFbo(gl, 1, 1),
    fboB: makeFbo(gl, 1, 1),
  }
  canvas.width = viewport.pixW
  canvas.height = viewport.pixH
  canvas.style.width = viewport.W + 'px'
  canvas.style.height = viewport.H + 'px'

  destroyFbo(gl, viewport.fboA); destroyFbo(gl, viewport.fboB)
  viewport.fboA = makeFbo(gl, viewport.pixW, viewport.pixH)
  viewport.fboB = makeFbo(gl, viewport.pixW, viewport.pixH)

  // Initial FBO clear — debug-freeze wants solid black, else dark bg.
  for (const f of [viewport.fboA, viewport.fboB]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo)
    if (debugFreeze) gl.clearColor(0, 0, 0, 1)
    else gl.clearColor(5 / 255, 6 / 255, 18 / 255, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const stage: ParticleStage = {
    cx: viewport.W / 2,
    cy: viewport.H * 0.42,
    bind: 0,
    currentField: null,
    nextField: null,
    transition: 0,
    entryProgress: debugFreeze ? 1 : 0
  }

  const particles = allocateParticles(viewport.W, viewport.H)
  const titleIdx = buildTitleIdx(particles)

  const trajectory = new OrbitalTrajectory()

  const mouse = { x: -1e6, y: -1e6 }

  const resize = () => {
    const prevW = Math.max(1, viewport.W)
    const prevH = Math.max(1, viewport.H)
    viewport.W = window.innerWidth
    viewport.H = window.innerHeight
    viewport.pixW = Math.max(1, Math.floor(viewport.W * dpr))
    viewport.pixH = Math.max(1, Math.floor(viewport.H * dpr))
    canvas.width = viewport.pixW
    canvas.height = viewport.pixH
    canvas.style.width = viewport.W + 'px'
    canvas.style.height = viewport.H + 'px'
    destroyFbo(gl, viewport.fboA); destroyFbo(gl, viewport.fboB)
    viewport.fboA = makeFbo(gl, viewport.pixW, viewport.pixH)
    viewport.fboB = makeFbo(gl, viewport.pixW, viewport.pixH)
    for (const f of [viewport.fboA, viewport.fboB]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo)
      if (debugFreeze) gl.clearColor(0, 0, 0, 1)
      else gl.clearColor(5 / 255, 6 / 255, 18 / 255, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    const sx = viewport.W / prevW
    const sy = viewport.H / prevH
    for (const p of particles) {
      p.x *= sx
      p.y *= sy
      p.vx *= sx
      p.vy *= sy
      p.hx = Math.random() * viewport.W
      p.hy = Math.random() * viewport.H
      p.introX *= sx
      p.introY *= sy
      p.ltxFrom *= sx
      p.ltyFrom *= sy
      p.ltxTo *= sx
      p.ltyTo *= sy
    }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(document.documentElement)

  const onMove = (e: MouseEvent) => { mouse.x = e.clientX; mouse.y = e.clientY }
  const onLeave = () => { mouse.x = -1e6; mouse.y = -1e6 }
  window.addEventListener('mousemove', onMove, { passive: true })
  window.addEventListener('mouseleave', onLeave, { passive: true })

  const loop = createRenderLoop({
    glState, particles, titleIdx, stage, trajectory, debugFreeze, mouse, viewport
  })
  loop.start()

  return {
    setStage(s) {
      if (s.cx !== undefined) stage.cx = s.cx
      if (s.cy !== undefined) stage.cy = s.cy
      if (s.bind !== undefined) stage.bind = s.bind
      if (s.transition !== undefined) stage.transition = s.transition
      if (s.entryProgress !== undefined) stage.entryProgress = s.entryProgress
      if (s.currentField !== undefined) stage.currentField = s.currentField
      if (s.nextField !== undefined) stage.nextField = s.nextField
    },
    setActive(active) {
      if (active && !loop.isRunning()) loop.start()
      else if (!active && loop.isRunning()) loop.stop()
    },
    dispose() {
      loop.stop()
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
