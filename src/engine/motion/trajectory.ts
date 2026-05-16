// Moved from particles.ts L663-L693 (trajX/Y/Z + first/second derivatives, W_ORB constant)
//
// What's here: Trajectory interface + OrbitalTrajectory implementation.
//   - evaluate(t) returns viewport-normalised position + first/second derivatives.
// What's NOT here: pose composition (./pose.ts) — pose consumes Trajectory via constructor injection.
//
// Extension point: add a new Trajectory implementation here (e.g., FigureEightTrajectory),
// then inject it where OrbitalTrajectory is currently constructed in particles.ts.

export interface TrajectorySample {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  ddx: number
  ddz: number
}

export interface Trajectory {
  evaluate(t: number, out: TrajectorySample): void
}

// 3-D body trajectory: broad orbital field + small
// perturbations. The loop keeps the velocity magnitude bounded away
// from zero, so yaw rotates smoothly through 2π once per orbit rather
// than flickering near low-speed moments (which is what made earlier
// versions read as "spinning in tight circles"). The perturbations
// are non-rational with the orbit, so each lap is slightly different.
// Current timing and amplitudes are intentionally wider than the original loop.
export class OrbitalTrajectory implements Trajectory {
  static readonly W_ORB = 2 * Math.PI / 18            // ~18 s orbit

  evaluate(t: number, out: TrajectorySample): void {
    const W = OrbitalTrajectory.W_ORB
    out.x =
      Math.sin(t * W)           * 0.68 +
      Math.sin(t * 0.31 + 1.1)  * 0.18 +
      Math.sin(t * 0.71 + 2.3)  * 0.06
    out.y =
      Math.sin(t * 0.13 + 0.5)  * 0.40 +
      Math.sin(t * 0.29 + 2.1)  * 0.12 +
      Math.sin(t * 0.57 + 1.4)  * 0.04
    out.z =
      Math.cos(t * W)           * 0.56 +
      Math.sin(t * 0.23 + 2.1)  * 0.13 +
      Math.sin(t * 0.61 + 3.1)  * 0.05
    out.dx =
      Math.cos(t * W)           * 0.68 * W +
      Math.cos(t * 0.31 + 1.1)  * 0.18 * 0.31 +
      Math.cos(t * 0.71 + 2.3)  * 0.06 * 0.71
    out.dy =
      Math.cos(t * 0.13 + 0.5)  * 0.40 * 0.13 +
      Math.cos(t * 0.29 + 2.1)  * 0.12 * 0.29 +
      Math.cos(t * 0.57 + 1.4)  * 0.04 * 0.57
    out.dz =
      -Math.sin(t * W)          * 0.56 * W +
      Math.cos(t * 0.23 + 2.1)  * 0.13 * 0.23 +
      Math.cos(t * 0.61 + 3.1)  * 0.05 * 0.61
    out.ddx =
      -Math.sin(t * W)          * 0.68 * W * W -
       Math.sin(t * 0.31 + 1.1) * 0.18 * 0.31 * 0.31 -
       Math.sin(t * 0.71 + 2.3) * 0.06 * 0.71 * 0.71
    out.ddz =
      -Math.cos(t * W)          * 0.56 * W * W -
       Math.sin(t * 0.23 + 2.1) * 0.13 * 0.23 * 0.23 -
       Math.sin(t * 0.61 + 3.1) * 0.05 * 0.61 * 0.61
  }
}
