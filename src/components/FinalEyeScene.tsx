import { lazy, memo, Suspense } from 'react'
import styles from './FinalEyeScene.module.css'
import type { DissolveDesign } from '../flow/dissolveDesign'

const loadClosingEye = () => import('../closing-eye/ClosingEye')
const StableClosingEye = memo(lazy(loadClosingEye))

export function preloadFinalEyeScene() {
  void loadClosingEye()
}

export default function FinalEyeScene({ present, exitProgress, startSettled = false, dissolveDesign }: {
  present: boolean
  exitProgress: number
  startSettled?: boolean
  dissolveDesign?: DissolveDesign
}) {
  if (!present) return null

  return (
    <div className={styles.layer}>
      <Suspense fallback={null}>
        <StableClosingEye
          exitProgress={exitProgress}
          startSettled={startSettled}
          dissolveDesign={dissolveDesign}
        />
      </Suspense>
    </div>
  )
}
