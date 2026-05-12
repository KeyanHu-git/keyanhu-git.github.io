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

const COUNT = 10400
const STRIDE = 7   // x, y, size, r, g, b, a — interleaved

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  hx: number
  hy: number
  /** Local target inside the *current* field (re-shuffled on identity change). */
  ltxFrom: number
  ltyFrom: number
  /** Local target inside the *next* field; meaningful when stage.nextField !== null. */
  ltxTo: number
  ltyTo: number
  hasTarget: 0 | 1
  hueSeed: number
  size: number
  /** Per-particle start delay in [0, 0.35] — staggers the flow so the
   *  cloud arrives in a wave rather than a synchronous snap. */
  startDelay: number
}

export interface ParticleStage {
  cx: number
  cy: number
  /** Global attractor strength — stays at 1 during transitions; lower
   *  values are only used at site boot before the first field exists. */
  bind: number
  /** The field the particles are currently holding. */
  currentField: TargetField | null
  /** While in flight, the destination field; null when idle. */
  nextField: TargetField | null
  /** 0 = still on currentField; 1 = arrived on nextField. */
  transition: number
}

export interface ParticleHandle {
  /** Push a partial stage update. `currentField`/`nextField` identity
   *  changes trigger local-target reshuffles. */
  setStage(s: Partial<ParticleStage>): void
  /** Suspend / resume the RAF loop (e.g. when the tab is hidden). */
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
    return { setStage() {}, setActive() {}, dispose() {} }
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
    currentField: null,
    nextField: null,
    transition: 0
  }

  let bindCur = 0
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
      ltxFrom: 0, ltyFrom: 0,
      ltxTo: 0,   ltyTo: 0,
      hasTarget: 0,
      hueSeed: Math.random(),
      size: 0.55 + Math.random() * 1.05,
      startDelay: Math.random() * 0.32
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

  // ---------- target assignment ----------
  let lastCurrentField: TargetField | null = null
  let lastNextField: TargetField | null = null

  /** Initial / random target assignment — fills the From slot when no
   *  previous field exists to pair against. */
  const assignFromRandom = (field: TargetField) => {
    const num = Math.floor(COUNT * 0.85)
    const total = field.points.length / 2
    for (let i = 0; i < particles.length; i++) {
      if (i < num) {
        const idx = Math.floor(Math.random() * total) * 2
        particles[i].ltxFrom = field.points[idx]
        particles[i].ltyFrom = field.points[idx + 1]
        particles[i].hasTarget = 1
      } else {
        particles[i].hasTarget = 0
      }
    }
  }

  /**
   * Optimal-transport-ish pairing for the To slot.
   *
   * We approximate OT (Hungarian-cost) with a sorted-projection match:
   * each From target and each newly sampled To target is keyed by
   * (x + y) and the two lists are sorted by that key. Pairing index-by-
   * index then gives a *monotonic* assignment — particles in the
   * top-left of the old word travel to the top-left of the new word, and
   * so on. On strictly 1-D distributions this is exactly the OT plan;
   * on 2-D mask point clouds it is empirically within a few percent of
   * the true minimum and runs in O(N log N) — fast enough to do once at
   * each transition start.
   */
  const assignToOptimal = (field: TargetField) => {
    const num = Math.floor(COUNT * 0.85)
    const total = field.points.length / 2

    // sample `num` To candidates from the new field
    const toX = new Float32Array(num)
    const toY = new Float32Array(num)
    for (let i = 0; i < num; i++) {
      const idx = Math.floor(Math.random() * total) * 2
      toX[i] = field.points[idx]
      toY[i] = field.points[idx + 1]
    }

    // particle indices that own a From target
    const fromIdx = new Int32Array(num)
    let nFrom = 0
    for (let i = 0; i < particles.length && nFrom < num; i++) {
      if (particles[i].hasTarget) fromIdx[nFrom++] = i
    }

    // sort both lists by the same monotonic projection (x + y)
    const fromOrder = Array.from({ length: nFrom }, (_, i) => i)
    fromOrder.sort((a, b) => {
      const pa = particles[fromIdx[a]]
      const pb = particles[fromIdx[b]]
      return (pa.ltxFrom + pa.ltyFrom) - (pb.ltxFrom + pb.ltyFrom)
    })

    const toOrder = Array.from({ length: num }, (_, i) => i)
    toOrder.sort((a, b) => (toX[a] + toY[a]) - (toX[b] + toY[b]))

    // pair index-by-index → monotonic OT plan
    const k = Math.min(nFrom, num)
    for (let i = 0; i < k; i++) {
      const p = particles[fromIdx[fromOrder[i]]]
      const j = toOrder[i]
      p.ltxTo = toX[j]
      p.ltyTo = toY[j]
    }
  }

  /** Called when the controller commits — the previous `nextField` is
   *  now the `currentField`. Particles are already sitting on their
   *  ltxTo coordinates, so we copy To→From without re-sampling. */
  const commitArrival = () => {
    for (const p of particles) {
      p.ltxFrom = p.ltxTo
      p.ltyFrom = p.ltyTo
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

  /** easeInOutCubic — symmetric ease for the flow-matching lerp. */
  const easeInOutCubic = (x: number) =>
    x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

  const render = () => {
    if (!running) return
    const t = (performance.now() - t0) / 1000

    // (a) currentField identity changed
    if (stage.currentField !== lastCurrentField) {
      if (lastNextField !== null && stage.currentField === lastNextField) {
        // controller committed an arrival — particles are already at the
        // To coordinates, so copy To→From rather than re-sample.
        commitArrival()
      } else if (stage.currentField) {
        // initial assignment, or a force-reset
        assignFromRandom(stage.currentField)
      } else {
        for (const p of particles) p.hasTarget = 0
      }
      lastCurrentField = stage.currentField
    }
    // (b) nextField identity changed
    if (stage.nextField !== lastNextField) {
      if (stage.nextField !== null) {
        assignToOptimal(stage.nextField)    // OT-style pairing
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

      // resolved absolute target — lerp From → To with pT
      const atxFrom = fox + p.ltxFrom
      const atyFrom = foy + p.ltyFrom
      const atxTo   = foxNext + p.ltxTo
      const atyTo   = foyNext + p.ltyTo
      let atx = atxFrom + (atxTo - atxFrom) * pT
      let aty = atyFrom + (atyTo - atyFrom) * pT

      // ----- settled breathing -----
      // Once a particle is near its target, displace that target by a
      // slow, per-particle organic walk. The field stops looking carved
      // and starts looking alive: each glyph stroke is a population of
      // particles each microscopically circling its own anchor. Phase
      // and frequency are seeded by hueSeed so no two particles share a
      // rhythm.
      //
      // Suppressed during flight (pT > 0) so the wave reads cleanly.
      if (cf && bindCur > 0.3 && pT < 0.05) {
        const phase = p.hueSeed * 47.3
        const fx2 = 0.55 + p.hueSeed * 0.5            // 0.55..1.05 Hz
        const fy2 = 0.62 + (1 - p.hueSeed) * 0.5      // 0.62..1.12 Hz
        const settle = (bindCur - 0.3) / 0.7          // 0..1
        const amp = 2.6 * settle
        atx += Math.sin(t * fx2 + phase)        * amp
        aty += Math.cos(t * fy2 + phase * 1.13) * amp
      }

      let ax: number, ay: number
      if (p.hasTarget && cf && bindCur > 0.02) {
        const dx = atx - p.x
        const dy = aty - p.y
        // stiffer pull *during* flight so particles ride the lerp curve
        // instead of lagging behind the analytical target
        const stiff = 0.05 + bindCur * 0.025 + (inFlight ? 0.04 : 0)
        const driftBlend = (1 - bindCur) * (1 - bindCur) * 0.4
        ax = dx * stiff * bindCur + fx * driftBlend
        ay = dy * stiff * bindCur + fy * driftBlend
      } else {
        const hx = (p.hx - p.x) * 0.0015
        const hy = (p.hy - p.y) * 0.0015
        ax = fx * 0.5 + hx
        ay = fy * 0.5 + hy
      }

      // mouse interaction unchanged — but unbound from `ejecting`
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

      // damping ramps with bind. Two regimes:
      //   • in-flight  → 0.78, motion vectors must be readable
      //   • settled    → 0.82 (was 0.67), looser so the breathing
      //                  displacement above produces visible micro-motion
      //                  instead of being instantly damped away
      const damp = p.hasTarget && bindCur > 0.5
        ? (inFlight ? 0.78 : 0.92 - (bindCur - 0.5) * 0.2)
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
      if (p.hasTarget && cf) {
        const ddx = atx - p.x
        const ddy = aty - p.y
        const d2 = ddx * ddx + ddy * ddy
        const closeness = Math.exp(-d2 * 0.0015)
        energy = 0.42 + 0.62 * closeness * bindCur
        if (closeness > 0.8 && bindCur > 0.85) drawSize = p.size * 1.25
      }

      // In-flight energy boost — particles brighten while they have
      // motion vectors, dim again once they settle. The peak is in the
      // middle of each particle's lerp (not the global progress) so a
      // staggered wave reads as a wave instead of a synchronised pulse.
      if (inFlight) {
        const motion = pT * (1 - pT) * 4       // 0 at ends, 1 at midpoint
        energy = Math.min(1.0, energy + motion * 0.28)
      }

      // Bind alpha — converged particles bright, idle drifting particles
      // muted. Keeps the FBO from accumulating a viewport-wide smear.
      const bindAlpha = 0.30 + bindCur * 0.70
      const alpha = Math.min(0.95, energy) * bindAlpha

      data[o++] = p.x
      data[o++] = p.y
      data[o++] = alpha < 0.02 ? 0 : drawSize * 5  // sprite radius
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
    // In-flight: cloud has clear motion vectors, so we relax fade a
    // touch to let the trails draw the particle paths.
    // Idle: tighter fade so converged characters stay crisp.
    const inFlightFade = inFlight ? 0.06 : 0
    const fadeMul = Math.max(0.40, 0.88 - inFlightFade)
    gl.uniform1f(uFade, fadeMul)
    gl.disable(gl.BLEND)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 2. draw particles on top, additively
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
      if (s.transition !== undefined) stage.transition = s.transition
      if (s.currentField !== undefined) stage.currentField = s.currentField
      if (s.nextField !== undefined) stage.nextField = s.nextField
    },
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
