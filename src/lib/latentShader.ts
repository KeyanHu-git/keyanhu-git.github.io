/**
 * Latent-space hero shader.
 *
 * Derived from Inigo Quilez, "Domain Warping (Procedural 2)" (iq/2013,
 * https://www.shadertoy.com/view/lsl3RH, CC BY-NC-SA 3.0).
 *
 * Modifications:
 *   • palette retuned for a deep indigo / warm rust (#D97757) / cool steel
 *     mix — the rust matches the Latent Orb accent.
 *   • time frequencies ×0.4 — pace from "biological" to "thinking".
 *   • mouse drives a latent-direction drift (u_latent_dir).
 *   • final colour inversion replaced with ACES-style tone map so the
 *     dark base stays dark.
 */

const VERT = /* glsl */ `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const FRAG = /* glsl */ `
precision highp float;

uniform vec2  u_resolution;
uniform vec2  u_latent_dir;
uniform float u_time;

const mat2 m = mat2(0.80, 0.60, -0.60, 0.80);

float noise(in vec2 p) {
  return sin(p.x) * sin(p.y);
}

float fbm4(vec2 p) {
  float f = 0.0;
  f += 0.5000 * noise(p); p = m * p * 2.02;
  f += 0.2500 * noise(p); p = m * p * 2.03;
  f += 0.1250 * noise(p); p = m * p * 2.01;
  f += 0.0625 * noise(p);
  return f / 0.9375;
}

float fbm6(vec2 p) {
  float f = 0.0;
  f += 0.500000 * (0.5 + 0.5 * noise(p)); p = m * p * 2.02;
  f += 0.250000 * (0.5 + 0.5 * noise(p)); p = m * p * 2.03;
  f += 0.125000 * (0.5 + 0.5 * noise(p)); p = m * p * 2.01;
  f += 0.062500 * (0.5 + 0.5 * noise(p)); p = m * p * 2.04;
  f += 0.031250 * (0.5 + 0.5 * noise(p));
  return f / 0.96875;
}

vec2 fbm4_2(vec2 p) { return vec2(fbm4(p), fbm4(p + vec2(7.8))); }
vec2 fbm6_2(vec2 p) { return vec2(fbm6(p + vec2(16.8)), fbm6(p + vec2(11.5))); }

float func(vec2 q, out vec4 ron) {
  q += 0.08 * u_latent_dir;
  q += 0.015 * sin(vec2(0.108, 0.092) * u_time + length(q) * vec2(4.1, 4.3));
  vec2 o = fbm4_2(0.9 * q);
  o += 0.04 * sin(vec2(0.048, 0.056) * u_time + length(o));
  vec2 n = fbm6_2(3.0 * o);
  ron = vec4(o, n);
  float f = 0.5 + 0.5 * fbm4(1.8 * q + 6.0 * n);
  return mix(f, f * f * f * 3.5, f * abs(n.x));
}

// ACES-ish tone map — keeps the dark base dark
vec3 toneMap(vec3 c) {
  return c / (1.0 + c);
}

void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - u_resolution.xy) / u_resolution.y;
  float e = 2.0 / u_resolution.y;
  vec4 on = vec4(0.0);
  float f = func(p, on);

  vec3 deepBg  = vec3(0.030, 0.025, 0.075);   // deep indigo
  vec3 violet  = vec3(0.180, 0.110, 0.260);   // dusty violet (energy)
  vec3 cream   = vec3(0.600, 0.580, 0.560);   // warm-neutral edge light
  vec3 steel   = vec3(0.150, 0.170, 0.300);   // cool steel halo
  vec3 rust    = vec3(0.851, 0.466, 0.341);   // #D97757 — the Latent Orb hue

  vec3 col = vec3(0.0);
  col = mix(deepBg, violet, f);
  col = mix(col, cream, dot(on.zw, on.zw));
  col = mix(col, rust,  smoothstep(0.55, 1.05, f * abs(on.y)) * 0.85);
  col = mix(col, steel, 0.5 * smoothstep(1.15, 1.30, abs(on.z) + abs(on.w)));
  col = clamp(col * f * 2.4, 0.0, 1.6);

  // pseudo-3D lighting (IQ trick) — finite difference normal
  vec4 kk;
  vec3 nor = normalize(vec3(
    func(p + vec2(e, 0.0), kk) - f,
    2.0 * e,
    func(p + vec2(0.0, e), kk) - f
  ));

  vec3 lig = normalize(vec3(0.7, 0.55, -0.4));
  float dif = clamp(0.35 + 0.65 * dot(nor, lig), 0.0, 1.0);
  vec3 lin = vec3(0.65, 0.72, 0.85) * (nor.y * 0.5 + 0.5)
           + vec3(0.32, 0.22, 0.16) * dif;
  col *= lin * 1.05;

  col = toneMap(col);
  col = pow(col, vec3(0.92));  // mild gamma lift

  // vignette
  float d = length(p);
  col *= 1.0 - smoothstep(0.85, 1.5, d) * 0.55;

  // dither
  float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (h - 0.5) / 255.0 * 2.0;

  gl_FragColor = vec4(col, 1.0);
}
`

export function initLatentShader(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext('webgl', {
    antialias: false,
    alpha: false,
    premultipliedAlpha: false,
    powerPreference: 'high-performance'
  }) as WebGLRenderingContext | null

  if (!gl) {
    canvas.style.background =
      'radial-gradient(ellipse at 50% 60%, #181230 0%, #050514 70%)'
    return () => {}
  }

  const compile = (type: number, source: string): WebGLShader => {
    const sh = gl.createShader(type)!
    gl.shaderSource(sh, source)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh)
      gl.deleteShader(sh)
      throw new Error('shader compile failed: ' + log)
    }
    return sh
  }

  const vs = compile(gl.VERTEX_SHADER, VERT)
  const fs = compile(gl.FRAGMENT_SHADER, FRAG)
  const program = gl.createProgram()!
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('program link failed: ' + gl.getProgramInfoLog(program))
  }
  gl.useProgram(program)

  // fullscreen triangle
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  )
  const posLoc = gl.getAttribLocation(program, 'a_position')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  const uRes = gl.getUniformLocation(program, 'u_resolution')
  const uTime = gl.getUniformLocation(program, 'u_time')
  const uLatentDir = gl.getUniformLocation(program, 'u_latent_dir')

  // latent direction — gently follows mouse with damping
  let targetDir: [number, number] = [0, 0]
  let smoothedDir: [number, number] = [0, 0]

  const onMove = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 2  // -1..1
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * 2
    targetDir = [x, -y]
  }
  canvas.addEventListener('mousemove', onMove, { passive: true })

  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    canvas.width = Math.max(1, Math.floor(w * dpr))
    canvas.height = Math.max(1, Math.floor(h * dpr))
    gl.viewport(0, 0, canvas.width, canvas.height)
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  const t0 = performance.now()
  let rafId = 0
  let running = true

  const render = () => {
    if (!running) return
    const t = (performance.now() - t0) / 1000

    // ease the latent direction
    smoothedDir[0] += (targetDir[0] - smoothedDir[0]) * 0.04
    smoothedDir[1] += (targetDir[1] - smoothedDir[1]) * 0.04

    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform1f(uTime, t)
    gl.uniform2f(uLatentDir, smoothedDir[0], smoothedDir[1])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    rafId = requestAnimationFrame(render)
  }
  render()

  return () => {
    running = false
    cancelAnimationFrame(rafId)
    ro.disconnect()
    canvas.removeEventListener('mousemove', onMove)
    gl.deleteProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    gl.deleteBuffer(buf)
  }
}
