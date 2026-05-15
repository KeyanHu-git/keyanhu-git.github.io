// Moved from particles.ts L217-L244 (DebugFreezeCfg + readDebugFreeze)
//
// What's here: URL/window-global debug-freeze parser (?debug=butterfly&yaw=...).
// What's NOT here: how the freeze is applied — that's threaded through pose/flap/render-loop callers.

/**
 * Debug-freeze configuration — parsed from URL (?debug=butterfly&yaw=&pitch=&roll=&flap=)
 * or from window.__BUTTERFLY_DEBUG. When active:
 *   - body pose is static (composed from supplied yaw/pitch/roll)
 *   - flap phase is fixed at sin(flap)
 *   - pitch clamp bypassed (full ±π range)
 *   - title + noise pools rendered invisible
 *   - FBO clears to solid black, fade = 0 (no trails)
 */
export interface DebugFreezeCfg {
  yaw: number
  pitch: number
  roll: number
  flap: number
}

export function readDebugFreeze(): DebugFreezeCfg | null {
  if (typeof window === 'undefined') return null
  const g = (window as unknown as { __BUTTERFLY_DEBUG?: Partial<DebugFreezeCfg> }).__BUTTERFLY_DEBUG
  if (g && typeof g === 'object') {
    return {
      yaw:   typeof g.yaw   === 'number' ? g.yaw   : 0,
      pitch: typeof g.pitch === 'number' ? g.pitch : 0,
      roll:  typeof g.roll  === 'number' ? g.roll  : 0,
      flap:  typeof g.flap  === 'number' ? g.flap  : Math.PI / 2
    }
  }
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('debug') !== 'butterfly') return null
    const num = (k: string, d: number) => {
      const v = params.get(k)
      const n = v == null ? NaN : Number(v)
      return Number.isFinite(n) ? n : d
    }
    return { yaw: num('yaw', 0), pitch: num('pitch', 0), roll: num('roll', 0), flap: num('flap', Math.PI / 2) }
  } catch { return null }
}
