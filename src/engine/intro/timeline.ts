export const INTRO_DURATION = 3.0

export interface IntroWeights {
  active: boolean
  elapsed: number
  titleMaterial: number
  butterflyMaterial: number
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export function easeInOutCubic(x: number): number {
  const t = clamp01(x)
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export function sampleIntroWeights(started: boolean, elapsed: number): IntroWeights {
  if (!started) {
    return {
      active: true,
      elapsed: 0,
      titleMaterial: 0,
      butterflyMaterial: 0,
    }
  }

  const active = elapsed < INTRO_DURATION
  return {
    active,
    elapsed,
    titleMaterial: active ? smoothstep(1.05, 2.55, elapsed) : 1,
    butterflyMaterial: active ? smoothstep(1.20, 2.80, elapsed) : 1,
  }
}

export function introProgress(
  elapsed: number,
  start: number,
  duration: number,
  delay: number
): number {
  return easeInOutCubic((elapsed - start - delay) / duration)
}
