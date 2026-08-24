import { lazy, memo, Suspense } from 'react'
import styles from './FinalEyeScene.module.css'
import {
  DEFAULT_DISSOLVE_DESIGN,
  type DissolveDesign,
} from '../flow/dissolveDesign'

const loadClosingEye = () => import('../closing-eye/ClosingEye')
const StableClosingEye = memo(lazy(loadClosingEye))

export function preloadFinalEyeScene() {
  void loadClosingEye()
}

export default function FinalEyeScene({
  prepare = true,
  visible,
  active,
  sessionId = 0,
  exitProgress,
  startSettled = false,
  dissolveDesign = DEFAULT_DISSOLVE_DESIGN,
  entranceProgress,
  opacity,
  progressSource,
}: {
  /** Keep the scene resource alive once it has been prepared. */
  prepare?: boolean
  /** Visual compositing is independent from renderer lifetime. */
  visible: boolean
  /** Only active scenes are allowed to own an animation-frame loop. */
  active: boolean
  /** Resets authored motion without rebuilding GPU resources. */
  sessionId?: number
  exitProgress: number
  startSettled?: boolean
  dissolveDesign?: DissolveDesign
  /** DEV studio hook: drive the existing eye-formation clock externally. */
  entranceProgress?: number
  /** DEV studio hook: keep the latent eye field hidden before handoff. */
  opacity?: number
  /** Imperative high-frequency transport source; avoids React at 360 Hz. */
  progressSource?: () => { entranceProgress?: number; exitProgress: number; sceneOpacity?: number }
}) {
  if (!prepare) return null

  // With an imperative source the canvas owns its high-frequency opacity.
  // React only controls the discrete mounted/hidden route state.
  const layerOpacity = visible ? (progressSource ? 1 : (opacity ?? 1)) : 0

  return (
    <div
      className={styles.layer}
      style={{ opacity: layerOpacity }}
      aria-hidden={!visible}
      data-eye-active={active ? 'true' : 'false'}
    >
      <Suspense fallback={null}>
        <StableClosingEye
          active={active}
          sessionId={sessionId}
          exitProgress={exitProgress}
          startSettled={startSettled}
          dissolveDesign={dissolveDesign}
          entranceProgress={entranceProgress}
          progressSource={progressSource}
        />
      </Suspense>
    </div>
  )
}
