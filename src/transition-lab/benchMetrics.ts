import {
  WIND_DISSOLVE_END,
  WIND_EYE_START,
} from '../flow/finalSceneTiming'

export type BenchRoute = 'eye-entry' | 'loop'

export type BenchPhase =
  | 'hold'
  | 'wind-catch'
  | 'erosion'
  | 'eye-handoff'
  | 'residual-current'
  | 'eye-resolve'
  | 'gaze-hold'
  | 'blink-release'
  | 'dissolve'
  | 'quiet-handoff'
  | 'name-gather'

export type FrameSample = {
  intervalMs: number
  progress: number
  phase: BenchPhase
  elapsedMs: number
  eyeSubmitMs: number | null
  eyeRuntimeState: string
}

export type LongTaskSample = {
  elapsedMs: number
  durationMs: number
}

export type ReactCommitSample = {
  elapsedMs: number
  durationMs: number
}

export type PhaseSummary = {
  id: BenchPhase
  label: string
  frameCount: number
  p95Ms: number
  p99Ms: number
  maxMs: number
  missedRefreshes: number
  overBudgetFrames: number
  longestCluster: number
}

export type RunReport = {
  refreshBudgetMs: number
  estimatedHz: number
  frameCount: number
  durationMs: number
  p50Ms: number
  p95Ms: number
  p99Ms: number
  maxMs: number
  missedRefreshes: number
  missedRatio: number
  overBudgetFrames: number
  longestCluster: number
  longTaskCount: number
  longTaskTotalMs: number
  maxLongTaskMs: number
  reactCommitP95Ms: number
  eyeSubmitMaxMs: number
  phases: PhaseSummary[]
  worstPhase: BenchPhase
  verdict: 'pass' | 'review' | 'fail' | 'invalid'
  invalidReason: string | null
  frames: FrameSample[]
}

export type AggregateReport = {
  runs: number
  refreshBudgetMs: number
  estimatedHz: number
  medianP95Ms: number
  worstP95Ms: number
  worstFrameMs: number
  medianMissedRatio: number
  maxCluster: number
  longTaskCount: number
  worstPhase: BenchPhase
  verdict: 'pass' | 'review' | 'fail' | 'invalid'
  latest: RunReport
}

const STANDARD_REFRESH_RATES = [240, 200, 180, 165, 144, 120, 100, 90, 75, 60]

const PHASE_LABELS: Record<BenchPhase, string> = {
  hold: 'word hold',
  'wind-catch': 'wind catches',
  erosion: 'particle erosion',
  'eye-handoff': 'eye handoff',
  'residual-current': 'residual current',
  'eye-resolve': 'eye resolve',
  'gaze-hold': 'gaze hold',
  'blink-release': 'blink / release',
  dissolve: 'dissolve',
  'quiet-handoff': 'quiet handoff',
  'name-gather': 'name gather',
}

function percentile(values: number[], quantile: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * quantile))
  return sorted[index]
}

function median(values: number[]) {
  return percentile(values, 0.5)
}

/**
 * Calibrate against the browser's actual presentation cadence. Quantising to
 * a known refresh rate prevents a handful of busy startup frames from turning
 * a 144 Hz panel into a fictitious 119 Hz budget.
 */
export function inferRefreshBudget(intervals: number[]) {
  const usable = intervals.filter((value) => value >= 3 && value <= 40)
  if (!usable.length) return 1000 / 60
  const lowerHalf = [...usable].sort((a, b) => a - b).slice(0, Math.max(8, Math.ceil(usable.length * 0.55)))
  const observed = median(lowerHalf)
  const nearest = STANDARD_REFRESH_RATES
    .map((hz) => ({ hz, interval: 1000 / hz }))
    .sort((a, b) => Math.abs(a.interval - observed) - Math.abs(b.interval - observed))[0]
  return Math.abs(nearest.interval - observed) / nearest.interval <= 0.18
    ? nearest.interval
    : observed
}

export function phaseAt(route: BenchRoute, progress: number, windDissolve: boolean): BenchPhase {
  if (route === 'loop') {
    if (progress < 0.06) return 'gaze-hold'
    if (progress < 0.36) return 'blink-release'
    if (progress < 0.68) return 'dissolve'
    if (progress < 0.74) return 'quiet-handoff'
    return 'name-gather'
  }

  if (!windDissolve) {
    if (progress < 0.08) return 'hold'
    if (progress < 0.30) return 'wind-catch'
    if (progress < 0.56) return 'erosion'
    if (progress < 0.78) return 'eye-handoff'
    return 'eye-resolve'
  }

  if (progress < 0.052) return 'hold'
  if (progress < 0.14) return 'wind-catch'
  if (progress < WIND_EYE_START) return 'erosion'
  if (progress < WIND_EYE_START + 0.055) return 'eye-handoff'
  if (progress < WIND_DISSOLVE_END) return 'residual-current'
  return 'eye-resolve'
}

function missedRefreshes(intervalMs: number, budgetMs: number) {
  return Math.max(0, Math.round(intervalMs / budgetMs) - 1)
}

function summarizeFrames(samples: FrameSample[], budgetMs: number) {
  const intervals = samples.map((sample) => sample.intervalMs)
  const overBudget = samples.map((sample) => sample.intervalMs > budgetMs * 1.5)
  let longestCluster = 0
  let cluster = 0
  overBudget.forEach((missed) => {
    if (missed) {
      cluster += 1
      longestCluster = Math.max(longestCluster, cluster)
    } else {
      cluster = 0
    }
  })
  return {
    frameCount: samples.length,
    p50Ms: percentile(intervals, 0.50),
    p95Ms: percentile(intervals, 0.95),
    p99Ms: percentile(intervals, 0.99),
    maxMs: Math.max(0, ...intervals),
    missedRefreshes: intervals.reduce((total, interval) => total + missedRefreshes(interval, budgetMs), 0),
    overBudgetFrames: overBudget.filter(Boolean).length,
    longestCluster,
  }
}

function verdictFor(
  p95Ms: number,
  p99Ms: number,
  missedRatio: number,
  longestCluster: number,
  maxLongTaskMs: number,
  budgetMs: number,
): RunReport['verdict'] {
  const pass = p95Ms <= budgetMs * 1.25
    && p99Ms <= budgetMs * 2
    && missedRatio <= 0.01
    && longestCluster <= 2
    && maxLongTaskMs < 50
  if (pass) return 'pass'
  const fail = p95Ms > budgetMs * 1.75
    || p99Ms > budgetMs * 3
    || missedRatio > 0.04
    || longestCluster > 4
    || maxLongTaskMs >= 80
  return fail ? 'fail' : 'review'
}

export function summarizeRun({
  frames,
  baselineIntervals,
  longTasks,
  reactCommits,
}: {
  frames: FrameSample[]
  baselineIntervals: number[]
  longTasks: LongTaskSample[]
  reactCommits: ReactCommitSample[]
}): RunReport {
  const refreshBudgetMs = inferRefreshBudget(baselineIntervals.length
    ? baselineIntervals
    : frames.map((frame) => frame.intervalMs))
  const total = summarizeFrames(frames, refreshBudgetMs)
  const phaseIds = [...new Set(frames.map((frame) => frame.phase))]
  const phases = phaseIds.map((id): PhaseSummary => {
    const phase = summarizeFrames(frames.filter((frame) => frame.phase === id), refreshBudgetMs)
    return { id, label: PHASE_LABELS[id], ...phase }
  })
  const worstPhase = [...phases].sort((a, b) => b.p95Ms - a.p95Ms)[0]?.id ?? 'hold'
  const durationMs = frames.reduce((totalMs, frame) => totalMs + frame.intervalMs, 0)
  const missedRatio = total.missedRefreshes / Math.max(1, total.frameCount + total.missedRefreshes)
  const maxLongTaskMs = Math.max(0, ...longTasks.map((task) => task.durationMs))
  // Chromium reduces background requestAnimationFrame to almost exactly 1 Hz.
  // That is not an animation result and must never be reported as a site
  // failure. A real main-thread freeze would also produce a matching Long Task.
  const oneHzFrames = frames.filter((frame) => frame.intervalMs >= 850 && frame.intervalMs <= 1150).length
  const invalidReason = oneHzFrames >= 2 && longTasks.length === 0
    ? 'background tab throttling detected — keep this lab in the foreground'
    : null
  const verdict = invalidReason
    ? 'invalid'
    : verdictFor(
        total.p95Ms,
        total.p99Ms,
        missedRatio,
        total.longestCluster,
        maxLongTaskMs,
        refreshBudgetMs,
      )

  return {
    refreshBudgetMs,
    estimatedHz: 1000 / refreshBudgetMs,
    frameCount: total.frameCount,
    durationMs,
    p50Ms: total.p50Ms,
    p95Ms: total.p95Ms,
    p99Ms: total.p99Ms,
    maxMs: total.maxMs,
    missedRefreshes: total.missedRefreshes,
    missedRatio,
    overBudgetFrames: total.overBudgetFrames,
    longestCluster: total.longestCluster,
    longTaskCount: longTasks.length,
    longTaskTotalMs: longTasks.reduce((sum, task) => sum + task.durationMs, 0),
    maxLongTaskMs,
    reactCommitP95Ms: percentile(reactCommits.map((commit) => commit.durationMs), 0.95),
    eyeSubmitMaxMs: Math.max(0, ...frames.map((frame) => frame.eyeSubmitMs ?? 0)),
    phases,
    worstPhase,
    verdict,
    invalidReason,
    frames,
  }
}

export function aggregateRuns(reports: RunReport[]): AggregateReport {
  if (!reports.length) throw new Error('Cannot aggregate an empty benchmark')
  const latest = reports.at(-1)!
  const validReports = reports.filter((report) => report.verdict !== 'invalid')
  const comparableReports = validReports.length ? validReports : reports
  const worstReport = [...comparableReports].sort((a, b) => b.p95Ms - a.p95Ms)[0]
  const verdict = reports.some((report) => report.verdict === 'invalid')
    ? 'invalid'
    : validReports.some((report) => report.verdict === 'fail')
      ? 'fail'
      : validReports.some((report) => report.verdict === 'review')
        ? 'review'
        : 'pass'
  return {
    runs: reports.length,
    refreshBudgetMs: median(comparableReports.map((report) => report.refreshBudgetMs)),
    estimatedHz: median(comparableReports.map((report) => report.estimatedHz)),
    medianP95Ms: median(comparableReports.map((report) => report.p95Ms)),
    worstP95Ms: Math.max(...comparableReports.map((report) => report.p95Ms)),
    worstFrameMs: Math.max(...comparableReports.map((report) => report.maxMs)),
    medianMissedRatio: median(comparableReports.map((report) => report.missedRatio)),
    maxCluster: Math.max(...comparableReports.map((report) => report.longestCluster)),
    longTaskCount: comparableReports.reduce((sum, report) => sum + report.longTaskCount, 0),
    worstPhase: worstReport.worstPhase,
    verdict,
    latest,
  }
}

export function phaseLabel(phase: BenchPhase) {
  return PHASE_LABELS[phase]
}
