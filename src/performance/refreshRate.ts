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

