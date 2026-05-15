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

// 3-D body trajectory — dominant CIRCULAR ORBIT (period 14 s) + small
// perturbations. The circle keeps the velocity magnitude bounded away
// from zero, so yaw rotates smoothly through 2π once per orbit rather
// than flickering near low-speed moments (which is what made earlier
// versions read as "spinning in tight circles"). The perturbations
// are non-rational with the orbit, so each lap is slightly different.
export class OrbitalTrajectory implements Trajectory {
  static readonly W_ORB = 2 * Math.PI / 14            // ~14 s orbit

  evaluate(t: number, out: TrajectorySample): void {
    const W = OrbitalTrajectory.W_ORB
    out.x =
      Math.sin(t * W)           * 0.50 +
      Math.sin(t * 0.41 + 1.1)  * 0.10 +
      Math.sin(t * 0.83 + 2.3)  * 0.04
    out.y =
      Math.sin(t * 0.15 + 0.5)  * 0.28 +
      Math.sin(t * 0.37 + 2.1)  * 0.08
    out.z =
      Math.cos(t * W)           * 0.50 +
      Math.sin(t * 0.31 + 2.1)  * 0.10 +
      Math.sin(t * 0.67 + 3.1)  * 0.04
    out.dx =
      Math.cos(t * W)           * 0.50 * W +
      Math.cos(t * 0.41 + 1.1)  * 0.10 * 0.41 +
      Math.cos(t * 0.83 + 2.3)  * 0.04 * 0.83
    out.dy =
      Math.cos(t * 0.15 + 0.5)  * 0.28 * 0.15 +
      Math.cos(t * 0.37 + 2.1)  * 0.08 * 0.37
    out.dz =
      -Math.sin(t * W)          * 0.50 * W +
      Math.cos(t * 0.31 + 2.1)  * 0.10 * 0.31 +
      Math.cos(t * 0.67 + 3.1)  * 0.04 * 0.67
    out.ddx =
      -Math.sin(t * W)          * 0.50 * W * W -
       Math.sin(t * 0.41 + 1.1) * 0.10 * 0.41 * 0.41 -
       Math.sin(t * 0.83 + 2.3) * 0.04 * 0.83 * 0.83
    out.ddz =
      -Math.cos(t * W)          * 0.50 * W * W -
       Math.sin(t * 0.31 + 2.1) * 0.10 * 0.31 * 0.31 -
       Math.sin(t * 0.67 + 3.1) * 0.04 * 0.67 * 0.67
  }
}
