// Moved from particles.ts L120-L178 (VS_PARTICLE, FS_PARTICLE, VS_QUAD, FS_FADE, FS_PRESENT)
//
// What's here: raw GLSL source strings.
// What's NOT here: compile/link runtime (./program.ts), shader-using passes (../render/loop.ts).
// Add new shader variants here. Keep them as plain strings so the bundler doesn't import a side-effecty module.

export const VS_PARTICLE = /* glsl */ `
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
