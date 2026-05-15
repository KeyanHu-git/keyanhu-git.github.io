// Moved from particles.ts L262-L279 (compile, link helpers)
//
// What's here: tiny WebGL compile/link wrappers that throw with the info log on failure.
// What's NOT here: program-vs-uniform location lookups — those live with the consumer (render loop).

export function compile(gl: WebGLRenderingContext, src: string, type: number): WebGLShader {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('shader: ' + gl.getShaderInfoLog(sh))
  }
  return sh
}

export function link(gl: WebGLRenderingContext, vs: WebGLShader, fs: WebGLShader): WebGLProgram {
  const p = gl.createProgram()!
  gl.attachShader(p, vs); gl.attachShader(p, fs)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(p))
  }
  return p
}
