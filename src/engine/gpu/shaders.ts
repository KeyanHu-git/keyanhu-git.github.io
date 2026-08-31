// Moved from particles.ts L120-L178 (VS_PARTICLE, FS_PARTICLE, VS_QUAD, FS_FADE, FS_PRESENT)
//
// What's here: raw GLSL source strings.
// What's NOT here: compile/link runtime (./program.ts), shader-using passes (../render/loop.ts).
// Add new shader variants here. Keep them as plain strings so the bundler doesn't import a side-effecty module.

export const VS_PARTICLE = /* glsl */ `
attribute vec2 a_pos;
attribute float a_size;
attribute vec4 a_color;
attribute float a_light_seed;
uniform vec2 u_viewport;
uniform float u_dpr;
uniform float u_time;
uniform float u_ambient_light;
varying vec4 v_color;

float hash11(float p) {
  return fract(sin(p * 127.1) * 43758.5453123);
}

float smoother01(float x) {
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float temporalNoise(float seed, float x) {
  float cell = floor(x);
  float local = fract(x);
  float a = hash11(seed + cell * 23.7);
  float b = hash11(seed + (cell + 1.0) * 23.7);
  return mix(a, b, smoother01(local));
}

float ambientLight(float seed, float time) {
  // The carrier itself changes speed continuously, so a particle does not
  // revisit its light targets at a fixed cadence. Every cell also receives
  // an independent hold duration and next target. This is a stochastic event
  // sequence, not a bank of phase-shifted oscillators.
  float baseSpeed = mix(0.13, 0.31, hash11(seed * 41.7 + 3.1));
  float paceSpeed = mix(0.024, 0.055, hash11(seed * 67.1 + 19.3));
  float paceOffset = hash11(seed * 109.7 + 7.9) * 83.0;
  float pace = temporalNoise(seed * 257.3 + 31.1, time * paceSpeed + paceOffset);
  float phase = time * baseSpeed
    + (pace - 0.5) * 0.62
    + hash11(seed * 83.3 + 11.7) * 97.0;
  float cell = floor(phase);
  float local = fract(phase);
  float hold = mix(0.10, 0.62, hash11(seed * 149.3 + cell * 37.1 + 2.7));
  float transition = clamp((local - hold) / (1.0 - hold), 0.0, 1.0);
  float eased = smoother01(transition);

  float state0 = step(0.5, hash11(seed * 191.9 + cell * 17.3));
  float state1 = step(0.5, hash11(seed * 191.9 + (cell + 1.0) * 17.3));
  float detail0 = hash11(seed * 313.7 + cell * 29.9 + 5.2);
  float detail1 = hash11(seed * 313.7 + (cell + 1.0) * 29.9 + 5.2);
  float level0 = mix(mix(0.50, 0.72, detail0), mix(1.08, 1.34, detail0), state0);
  float level1 = mix(mix(0.50, 0.72, detail1), mix(1.08, 1.34, detail1), state1);
  return mix(level0, level1, eased);
}

void main() {
  vec2 clip = (a_pos / u_viewport) * 2.0 - 1.0;
  clip.y = -clip.y;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = a_size * u_dpr;
  float light = u_ambient_light > 0.5
    ? ambientLight(a_light_seed, u_time)
    : 1.0;
  v_color = vec4(a_color.rgb, a_color.a * light);
}
`

export const FS_PARTICLE = /* glsl */ `
precision highp float;
uniform float u_edge_power;
varying vec4 v_color;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float alpha = pow(1.0 - d, u_edge_power);
  gl_FragColor = vec4(v_color.rgb, v_color.a * alpha);
}
`

export const VS_QUAD = /* glsl */ `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = (a_pos + 1.0) * 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// Fade pass: sample previous frame, multiply by fade < 1 → trails decay.
// Y-flipped sample because gl_FragCoord origin is bottom-left.
export const FS_FADE = /* glsl */ `
precision highp float;
uniform sampler2D u_prev;
uniform float u_fade;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_prev, v_uv);
  // Optical black is the stable scene substrate. Fade emitted light relative
  // to it instead of multiplying the substrate itself down to absolute black.
  vec3 background = vec3(0.00784314, 0.00784314, 0.02745098);
  vec3 faded = background + (c.rgb - background) * u_fade;
  gl_FragColor = vec4(max(faded, background), 1.0);
}
`

export const FS_PRESENT = /* glsl */ `
precision highp float;
uniform sampler2D u_tex;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(c.rgb, 1.0);
}
`
