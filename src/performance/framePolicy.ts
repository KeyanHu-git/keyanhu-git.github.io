/**
 * Performance policy for the main particle field.
 *
 * The upper-quality path is intentionally immutable: at 120 Hz and above,
 * feedback persistence and the full particle population remain exactly as
 * authored. Slower delivery gets more wall-clock-consistent trail decay and
 * is prevented from reducing structural motion to a visibly stepped cadence.
 */

const HIGH_FIDELITY_FRAME_MS = 1000 / 120

export function cadenceCorrectedFeedbackFade(baseFade: number, frameMs: number) {
  const safeBase = Math.max(0, Math.min(1, baseFade))
  const elapsed = Math.max(0.5, Math.min(50, frameMs))
  const elapsedHighFidelityFrames = Math.max(1, elapsed / HIGH_FIDELITY_FRAME_MS)
  return Math.pow(safeBase, elapsedHighFidelityFrames)
}

export function simulationWorkBudget(frameBudgetMs: number) {
  // Low-refresh displays have real CPU headroom that the former 8.5 ms cap
  // left unused. High-refresh displays retain the existing 1.45 ms floor.
  return Math.max(1.45, Math.min(12, frameBudgetMs * 0.72))
}

export function maximumSimulationCohorts(frameBudgetMs: number) {
  const refreshHz = 1000 / Math.max(1, frameBudgetMs)
  // Keep every particle at >= ~55–60 simulation updates/s. A 60/75/90 Hz
  // device therefore runs one coherent pass instead of a 15–30 Hz skeleton;
  // high-refresh devices can still amortise work without losing fluidity.
  if (refreshHz < 110) return 1
  if (refreshHz < 170) return 2
  if (refreshHz < 230) return 3
  return 4
}
