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
  present,
  exitProgress,
  startSettled = false,
  dissolveDesign = DEFAULT_DISSOLVE_DESIGN,
  entranceProgress,
  opacity,
}: {
  present: boolean
  exitProgress: number
  startSettled?: boolean
  dissolveDesign?: DissolveDesign
  /** DEV studio hook: drive the existing eye-formation clock externally. */
  entranceProgress?: number
  /** DEV studio hook: keep the latent eye field hidden before handoff. */
  opacity?: number
}) {
  if (!present) return null

  return (
    <div className={styles.layer} style={opacity === undefined ? undefined : { opacity }}>
      <Suspense fallback={null}>
        <StableClosingEye
          exitProgress={exitProgress}
          startSettled={startSettled}
          dissolveDesign={dissolveDesign}
          entranceProgress={entranceProgress}
        />
      </Suspense>
    </div>
  )
}
