type TimerQuery = object

interface DisjointTimerQueryExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
  QUERY_RESULT_AVAILABLE_EXT: number
  QUERY_RESULT_EXT: number
  createQueryEXT(): TimerQuery | null
  deleteQueryEXT(query: TimerQuery): void
  beginQueryEXT(target: number, query: TimerQuery): void
  endQueryEXT(target: number): void
  getQueryObjectEXT(query: TimerQuery, pname: number): unknown
}

/**
 * Non-blocking WebGL1 GPU timing for the development performance lab.
 * Results arrive a few frames late; the render loop never waits for them.
 */
export class WebGlGpuTimer {
  private readonly ext: DisjointTimerQueryExtension | null
  private readonly pending: TimerQuery[] = []
  private active: TimerQuery | null = null
  latestMs = -1

  constructor(private readonly gl: WebGLRenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query') as
      DisjointTimerQueryExtension | null
  }

  begin() {
    this.poll()
    const ext = this.ext
    if (!ext || this.active || this.pending.length >= 4) return
    const query = ext.createQueryEXT()
    if (!query) return
    ext.beginQueryEXT(ext.TIME_ELAPSED_EXT, query)
    this.active = query
  }

  end() {
    const ext = this.ext
    if (!ext || !this.active) return
    ext.endQueryEXT(ext.TIME_ELAPSED_EXT)
    this.pending.push(this.active)
    this.active = null
  }

  dispose() {
    const ext = this.ext
    if (!ext) return
    this.pending.forEach((query) => ext.deleteQueryEXT(query))
    this.pending.length = 0
    if (this.active) ext.deleteQueryEXT(this.active)
    this.active = null
  }

  private poll() {
    const ext = this.ext
    const query = this.pending[0]
    if (!ext || !query) return
    const available = Boolean(ext.getQueryObjectEXT(
      query,
      ext.QUERY_RESULT_AVAILABLE_EXT,
    ))
    if (!available) return
    const disjoint = Boolean(this.gl.getParameter(ext.GPU_DISJOINT_EXT))
    const elapsedNs = Number(ext.getQueryObjectEXT(query, ext.QUERY_RESULT_EXT))
    if (!disjoint && Number.isFinite(elapsedNs)) this.latestMs = elapsedNs / 1_000_000
    ext.deleteQueryEXT(query)
    this.pending.shift()
  }
}
