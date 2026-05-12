/**
 * Particle transport engine — WebGL renderer, FBO ping-pong trails.
 *
 *   "Generation is distribution transfer."
 *
 * Each particle is assigned a *local* target (an offset relative to the
 * field origin) when the field changes. Per-frame the absolute target
 * tx/ty is computed from `stage.cx + local_offset` — so as the owning
 * section scrolls, the targets travel with it smoothly and we never
 * reshuffle assignments during scroll. That was the source of the
 * "defocus accumulating" artefact.
 *
 * Trails come from a proper feedback loop: two framebuffers ping-pong
 * each frame. We draw the previous frame's texture onto the current
 * one with a multiplicative fade, then draw new particles on top, then
 * blit current to screen. No browser-side preserveDrawingBuffer; we
 * own the decay.
 */

import type { TargetField } from './textTargets'

const COUNT = 5200
const STRIDE = 7   // x, y, size, r, g, b, a — interleaved

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  hx: number
  hy: number
  // local target coordinates — relative to the active field origin.
  // Re-assigned only when the field identity changes.
  ltx: number
  lty: number
  hasTarget: 0 | 1
  hueSeed: number
  size: number
}

export interface ParticleStage {
  cx: number
  cy: number
  bind: number
  field: TargetField | null
}

export interface ParticleHandle {
  setStage(s: Partial<ParticleStage>): void
  setScrollVelocity(dy: number): void
  setVisibility(v: number): void
  /** Suspend / resume the RAF loop. Used to fully pause the engine
   *  when the hero is off-screen (no point simulating 5000 particles
   *  while the user is reading the issue). */
  setActive(active: boolean): void
  dispose(): void
}

const PALETTE: [number, number, number][] = [
  [217, 119, 87],
  [231, 138, 96],
  [196,  98,  74],
  [218, 140, 138],
  [167, 139, 255],
  [142, 124, 224],
  [240, 234, 222],
]

function pickHue(seed: number): [number, number, number] {
  const i = Math.min(PALETTE.length - 1, Math.floor(seed * PALETTE.length))
  return PALETTE[i]
}

// ---------- shaders ----------

const VS_PARTICLE = /* glsl */ `
attribute vec2 a_pos;
attribute float a_size;
attribute vec4 a_color;
uniform vec2 u_viewport;
uniform float u_dpr;
varying vec4 v_color;
void main() {
  vec2 clip = (a_pos / u_viewport) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = a_size * u_dpr;
  v_color = a_color;
}
`

const FS_PARTICLE = /* glsl */ `
precision highp float;
varying vec4 v_color;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float alpha = pow(1.0 - d, 1.7);
  gl_FragColor = vec4(v_color.rgb, v_color.a * alpha);
}
`

const VS_QUAD = /* glsl */ `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = (a_pos + 1.0) * 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// Fade pass: sample previous frame, multiply by fade < 1 → trails decay.
// Y-flipped sample because gl_FragCoord origin is bottom-left.
const FS_FADE = /* glsl */ `
precision highp float;
uniform sampler2D u_prev;
uniform float u_fade;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_prev, v_uv);
  gl_FragColor = vec4(c.rgb * u_fade, 1.0);
}
`

const FS_PRESENT = /* glsl */ `
precision highp float;
uniform sampler2D u_tex;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(c.rgb, 1.0);
}
`

// ---------- engine ----------

interface FBO {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  w: number
  h: number
}

function makeFbo(gl: WebGLRenderingContext, w: number, h: number): FBO {
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const fbo = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  return { fbo, tex, w, h }
}

function destroyFbo(gl: WebGLRenderingContext, f: FBO) {
  gl.deleteFramebuffer(f.fbo)
  gl.deleteTexture(f.tex)
}

export function initParticles(canvas: HTMLCanvasElement): ParticleHandle {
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
    return {
      setStage() {}, setScrollVelocity() {}, setVisibility() {},
      setActive() {}, dispose() {}
    }
  }

  const compile = (src: string, type: number) => {
    const sh = gl.createShader(type)!
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(sh))
    }
    return sh
  }
  const link = (vs: WebGLShader, fs: WebGLShader) => {
    const p = gl.createProgram()!
    gl.attachShader(p, vs); gl.attachShader(p, fs)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('link: ' + gl.getProgramInfoLog(p))
    }
    return p
  }

  const progParticle = link(
    compile(VS_PARTICLE, gl.VERTEX_SHADER),
    compile(FS_PARTICLE, gl.FRAGMENT_SHADER)
  )
  const progFade = link(
    compile(VS_QUAD, gl.VERTEX_SHADER),
    compile(FS_FADE, gl.FRAGMENT_SHADER)
  )
  const progPresent = link(
    compile(VS_QUAD, gl.VERTEX_SHADER),
    compile(FS_PRESENT, gl.FRAGMENT_SHADER)
  )

  const aPos = gl.getAttribLocation(progParticle, 'a_pos')
  const aSize = gl.getAttribLocation(progParticle, 'a_size')
  const aColor = gl.getAttribLocation(progParticle, 'a_color')
  const uViewport = gl.getUniformLocation(progParticle, 'u_viewport')
  const uDprP = gl.getUniformLocation(progParticle, 'u_dpr')

  const aQuadFade = gl.getAttribLocation(progFade, 'a_pos')
  const uPrev = gl.getUniformLocation(progFade, 'u_prev')
  const uFade = gl.getUniformLocation(progFade, 'u_fade')

  const aQuadPresent = gl.getAttribLocation(progPresent, 'a_pos')
  const uPresTex = gl.getUniformLocation(progPresent, 'u_tex')

  const particleBuf = gl.createBuffer()!
  const data = new Float32Array(COUNT * STRIDE)

  const quadBuf = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  let W = window.innerWidth
  let H = window.innerHeight
  let pixW = Math.max(1, Math.floor(W * dpr))
  let pixH = Math.max(1, Math.floor(H * dpr))

  let fboA = makeFbo(gl, pixW, pixH)
  let fboB = makeFbo(gl, pixW, pixH)

  // ensure they start cleared
  for (const f of [fboA, fboB]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo)
    gl.clearColor(5 / 255, 6 / 255, 18 / 255, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const stage: ParticleStage = {
    cx: W / 2,
    cy: H * 0.42,
    bind: 0,
    field: null
  }

  let scrollVel = 0
  let visibility = 1, visCur = 1
  let bindCur = 0, scrollDriftX = 0
  let mouseX = -1e6, mouseY = -1e6

  const particles: Particle[] = []
  for (let i = 0; i < COUNT; i++) {
    particles.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.6,
      vy: (Math.random() - 0.5) * 0.6,
      hx: Math.random() * W,
      hy: Math.random() * H,
      ltx: 0, lty: 0,
      hasTarget: 0,
      hueSeed: Math.random(),
      size: 0.9 + Math.random() * 1.6
    })
  }

  const resize = () => {
    W = window.innerWidth
    H = window.innerHeight
    pixW = Math.max(1, Math.floor(W * dpr))
    pixH = Math.max(1, Math.floor(H * dpr))
    canvas.width = pixW
    canvas.height = pixH
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    destroyFbo(gl, fboA); destroyFbo(gl, fboB)
    fboA = makeFbo(gl, pixW, pixH)
    fboB = makeFbo(gl, pixW, pixH)
    for (const f of [fboA, fboB]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo)
      gl.clearColor(5 / 255, 6 / 255, 18 / 255, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    for (const p of particles) {
      p.hx = Math.random() * W
      p.hy = Math.random() * H
    }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(document.documentElement)

  const onMove = (e: MouseEvent) => { mouseX = e.clientX; mouseY = e.clientY }
  const onLeave = () => { mouseX = -1e6; mouseY = -1e6 }
  window.addEventListener('mousemove', onMove, { passive: true })
  window.addEventListener('mouseleave', onLeave, { passive: true })

  // ---------- target assignment — ONLY on field identity change ----------
  let lastFieldRef: TargetField | null = null

  const assignLocalTargets = () => {
    const field = stage.field
    if (!field || field.points.length === 0) {
      for (const p of particles) p.hasTarget = 0
      return
    }
    const num = Math.floor(COUNT * 0.85)
    const total = field.points.length / 2
    for (let i = 0; i < particles.length; i++) {
      if (i < num) {
        const idx = Math.floor(Math.random() * total) * 2
        particles[i].ltx = field.points[idx]
        particles[i].lty = field.points[idx + 1]
        particles[i].hasTarget = 1
      } else {
        particles[i].hasTarget = 0
      }
    }
  }

  // ---------- main loop ----------

  let raf = 0
  let running = true
  const t0 = performance.now()

  const flow = (x: number, y: number, t: number): [number, number] => {
    const a = 0.0035
    return [
      Math.sin(y * a + t * 0.4) - Math.cos(x * 0.0026 + t * 0.3) * 0.6,
      -Math.cos(x * a + t * 0.35) + Math.sin(y * 0.0026 + t * 0.32) * 0.6
    ]
  }

  const render = () => {
    if (!running) return
    const t = (performance.now() - t0) / 1000

    // reshuffle ONLY when the field changes identity
    if (stage.field !== lastFieldRef) {
      lastFieldRef = stage.field
      assignLocalTargets()
    }

    // adaptive bind decay: drop fast when scrolling away
    const bindSmooth = stage.bind < bindCur
      ? 0.14 + Math.min(0.25, Math.abs(scrollVel) * 0.012)
      : 0.07
    const prevBind = bindCur
    bindCur += (stage.bind - bindCur) * bindSmooth
    scrollDriftX += (scrollVel * 0.18 - scrollDriftX) * 0.08
    visCur += (visibility - visCur) * 0.06

    // ejection: when bind crashes from high → low, kick still-clustered
    // particles outward so the text shape doesn't ghost in the FBO
    const ejecting = prevBind > 0.5 && bindCur < 0.3

    const field = stage.field
    const fox = field ? stage.cx - field.width / 2 : 0
    const foy = field ? stage.cy - field.height / 2 : 0

    // ===== SIM + WRITE BUFFER =====
    let o = 0
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i]
      const [fx, fy] = flow(p.x, p.y, t)

      // resolved absolute target from local coords + current field origin
      const atx = fox + p.ltx
      const aty = foy + p.lty

      let ax: number, ay: number
      if (p.hasTarget && field && bindCur > 0.02) {
        const dx = atx - p.x
        const dy = aty - p.y
        const stiff = 0.04 + bindCur * 0.025
        // when nearly bound, sharply damp drift to suppress orbit-trails
        const driftBlend = (1 - bindCur) * (1 - bindCur) * 0.4
        ax = dx * stiff * bindCur + fx * driftBlend
        ay = dy * stiff * bindCur + fy * driftBlend
      } else {
        const hx = (p.hx - p.x) * 0.0015
        const hy = (p.hy - p.y) * 0.0015
        ax = fx * 0.5 + hx
        ay = fy * 0.5 + hy
      }

      ax += scrollDriftX * 0.4

      const mdx = mouseX - p.x
      const mdy = mouseY - p.y
      const m2 = mdx * mdx + mdy * mdy
      if (m2 < 22000) {
        const inv = 1 / (m2 + 60)
        if (p.hasTarget && bindCur > 0.5) {
          ax -= mdx * inv * 65
          ay -= mdy * inv * 65
        } else {
          ax += mdx * inv * 22
          ay += mdy * inv * 22
        }
      }

      // bind-drop kick: push the particle radially away from its (now-stale)
      // target so the previous text silhouette stops lingering in the FBO
      if (ejecting && p.hasTarget && field) {
        const ex = p.x - atx
        const ey = p.y - aty
        const er = Math.sqrt(ex * ex + ey * ey) + 0.001
        p.vx += (ex / er) * 5.0
        p.vy += (ey / er) * 5.0
      }

      // damping increases sharply with bind — fully-bound particles
      // freeze near their target instead of orbiting, killing trail lines
      const damp = p.hasTarget && bindCur > 0.5
        ? 0.92 - (bindCur - 0.5) * 0.5   // 0.92 at 0.5 → 0.67 at 1.0
        : 0.92
      p.vx = p.vx * damp + ax
      p.vy = p.vy * damp + ay
      p.x += p.vx
      p.y += p.vy

      if (p.x < -30) p.x = W + 30
      if (p.x > W + 30) p.x = -30
      if (p.y < -30) p.y = H + 30
      if (p.y > H + 30) p.y = -30

      // colour + render attributes
      const [r, g, b] = pickHue(p.hueSeed)
      let energy = 0.4
      let drawSize = p.size
      if (p.hasTarget && field) {
        const ddx = atx - p.x
        const ddy = aty - p.y
        const d2 = ddx * ddx + ddy * ddy
        const closeness = Math.exp(-d2 * 0.0015)
        energy = 0.42 + 0.62 * closeness * bindCur
        if (closeness > 0.8 && bindCur > 0.85) drawSize = p.size * 1.3
      }
      // Dim particles globally when bind is low — converged particles
      // are bright, dispersing/wandering particles are muted. This is
      // what stops the canvas from accumulating a full-viewport smear
      // every time we hand the cloud from one section to the next.
      const bindAlpha = 0.30 + bindCur * 0.70
      const alpha = Math.min(0.95, energy) * visCur * bindAlpha

      data[o++] = p.x
      data[o++] = p.y
      data[o++] = alpha < 0.02 ? 0 : drawSize * 6
      data[o++] = r / 255
      data[o++] = g / 255
      data[o++] = b / 255
      data[o++] = alpha < 0.02 ? 0 : alpha
    }

    // ===== DRAW INTO FBO_A =====

    // bind a (target), set viewport
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboA.fbo)
    gl.viewport(0, 0, pixW, pixH)

    // 1. blit b → a with multiplicative fade
    gl.useProgram(progFade)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
    gl.enableVertexAttribArray(aQuadFade)
    gl.vertexAttribPointer(aQuadFade, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, fboB.tex)
    gl.uniform1i(uPrev, 0)
    // aggressive fade during scroll, bind transitions, low visibility,
    // OR low bind (particles dispersing → trails would otherwise smear
    // the entire viewport during section-boundary release windows).
    const scrollFade = Math.min(0.5, Math.abs(scrollVel) * 0.012)
    const transFade  = Math.abs(stage.bind - bindCur) * 0.8
    const visFade    = Math.max(0, (0.85 - visCur)) * 0.7
    const bindFade   = Math.max(0, 0.80 - bindCur) * 0.55
    const fadeMul = Math.max(0.18, 0.84 - scrollFade - transFade - visFade - bindFade)
    gl.uniform1f(uFade, fadeMul)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 2. draw particles on top, additively — but skip entirely when
    // the cloud is essentially invisible. This guarantees that when the
    // user scrolls into the Issue, the canvas resolves to pure FBO
    // decay (i.e. fades to black within ~10 frames) instead of
    // continuing to splat new particles each frame.
    if (visCur > 0.06) {
      gl.useProgram(progParticle)
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
      gl.enableVertexAttribArray(aPos)
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, STRIDE * 4, 0)
      gl.enableVertexAttribArray(aSize)
      gl.vertexAttribPointer(aSize, 1, gl.FLOAT, false, STRIDE * 4, 8)
      gl.enableVertexAttribArray(aColor)
      gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, STRIDE * 4, 12)
      gl.uniform2f(uViewport, W, H)
      gl.uniform1f(uDprP, dpr)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, COUNT)
    }

    // ===== PRESENT FBO_A → SCREEN =====
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, pixW, pixH)
    gl.useProgram(progPresent)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
    gl.enableVertexAttribArray(aQuadPresent)
    gl.vertexAttribPointer(aQuadPresent, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, fboA.tex)
    gl.uniform1i(uPresTex, 0)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // ===== SWAP =====
    const tmp = fboA
    fboA = fboB
    fboB = tmp

    raf = requestAnimationFrame(render)
  }
  render()

  return {
    setStage(s) {
      if (s.cx !== undefined) stage.cx = s.cx
      if (s.cy !== undefined) stage.cy = s.cy
      if (s.bind !== undefined) stage.bind = s.bind
      if (s.field !== undefined) stage.field = s.field
    },
    setScrollVelocity(dy) { scrollVel = dy },
    setVisibility(v) { visibility = Math.max(0, Math.min(1, v)) },
    setActive(active) {
      if (active && !running) {
        running = true
        raf = requestAnimationFrame(render)
      } else if (!active && running) {
        running = false
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    dispose() {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseleave', onLeave)
      destroyFbo(gl, fboA); destroyFbo(gl, fboB)
      gl.deleteProgram(progParticle)
      gl.deleteProgram(progFade)
      gl.deleteProgram(progPresent)
      gl.deleteBuffer(particleBuf)
      gl.deleteBuffer(quadBuf)
    }
  }
}
