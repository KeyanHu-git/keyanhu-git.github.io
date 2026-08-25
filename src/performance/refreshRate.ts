/** Refresh cadences commonly exposed by desktop and mobile displays. */
export const STANDARD_REFRESH_RATES = [
  480, 360, 300, 280, 240, 200, 180, 165, 144, 120, 100, 90, 75, 60, 50,
] as const

function percentile(values: number[], quantile: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * quantile))
  return sorted[index]
}

/**
 * Infer the browser's delivered presentation cadence from foreground RAFs.
 * Browsers do not expose a reliable nominal monitor-refresh property; short
 * intervals are therefore sampled and snapped only when close to a standard
 * cadence. Dropped frames are deliberately excluded from the lower quantile.
 */
export function inferRefreshBudget(intervals: number[]) {
  // 360 Hz is 2.78 ms and 480 Hz is 2.08 ms. Keep headroom below both while
  // rejecting impossible timer noise and background-tab throttling.
  const usable = intervals.filter((value) => value >= 1.4 && value <= 50)
  if (!usable.length) return 1000 / 60
  const fastestCadence = [...usable]
    .sort((a, b) => a - b)
    .slice(0, Math.max(12, Math.ceil(usable.length * 0.60)))
  const observed = percentile(fastestCadence, 0.5)
  const nearest = STANDARD_REFRESH_RATES
    .map((hz) => ({ hz, interval: 1000 / hz }))
    .sort((a, b) => Math.abs(a.interval - observed) - Math.abs(b.interval - observed))[0]
  return Math.abs(nearest.interval - observed) / nearest.interval <= 0.14
    ? nearest.interval
    : observed
}

let monitorStarted = false
let monitorRaf = 0
let measuredBudgetMs: number | null = null
let monitorSamples: number[] = []

/**
 * Start before React mounts so this callback enters the RAF queue ahead of
 * the expensive scene loops. It samples presentation timestamps only; after
 * calibration it stops, so production does not retain a second render loop.
 */
export function startDisplayRefreshMonitor() {
  if (monitorStarted || typeof window === 'undefined') return
  monitorStarted = true
  let previous = 0
  const tick = (now: number) => {
    // Queue first: later scene work cannot make the probe miss registration
    // for the next presentation tick.
    monitorRaf = window.requestAnimationFrame(tick)
    if (previous > 0) {
      const interval = now - previous
      if (interval >= 1.4 && interval <= 50) monitorSamples.push(interval)
    }
    previous = now
    if (monitorSamples.length >= 180) {
      measuredBudgetMs = inferRefreshBudget(monitorSamples)
      window.cancelAnimationFrame(monitorRaf)
      monitorRaf = 0
    }
  }
  const restart = () => {
    if (document.hidden) return
    if (monitorRaf) window.cancelAnimationFrame(monitorRaf)
    monitorSamples = []
    previous = 0
    monitorRaf = window.requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', restart)
  window.addEventListener('resize', restart)
  restart()
}

export function getMeasuredRefreshBudget() {
  return measuredBudgetMs
}
