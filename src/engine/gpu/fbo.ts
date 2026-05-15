// Moved from particles.ts L182-L206 (FBO type, makeFbo, destroyFbo)
//
// What's here: GL framebuffer-with-texture pair allocation.
// What's NOT here: shader source (./shaders.ts), compile/link helpers (./program.ts).

export interface FBO {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  w: number
  h: number
}

export function makeFbo(gl: WebGLRenderingContext, w: number, h: number): FBO {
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

export function destroyFbo(gl: WebGLRenderingContext, f: FBO) {
  gl.deleteFramebuffer(f.fbo)
  gl.deleteTexture(f.tex)
}
