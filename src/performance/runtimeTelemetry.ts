/**
 * Allocation-free DEV telemetry shared by the two independent WebGL loops.
 *
 * DOM data attributes remain a low-rate human inspection surface, but they
 * are unsuitable for per-frame measurement because every write serialises a
 * number and mutates an element. Transition Lab reads this in-memory snapshot
 * so its observer does not become part of the workload.
 */
export const runtimeFrameTelemetry = {
  main: {
    sampledAt: 0,
    frameCpuMs: 0,
    simulationMs: 0,
    submitMs: 0,
    gpuMs: -1,
    cohorts: 1,
    maxCohorts: 1,
    fullSimulationEstimateMs: 0,
    workBudgetMs: 0,
    feedbackFade: 0,
    motionEnergy: 0,
    alphaMass: 0,
    meanParticleSize: 0,
  },
  eye: {
    sampledAt: 0,
    submitMs: 0,
    rendered: false,
  },
}
