import { lazy, memo, Suspense } from 'react'
import styles from './FinalEyeScene.module.css'

const loadClosingEye = () => import('../closing-eye/ClosingEye')
const StableClosingEye = memo(lazy(loadClosingEye))

export function preloadFinalEyeScene() {
  void loadClosingEye()
}

export default function FinalEyeScene({ present, exitProgress, startSettled = false }: {
  present: boolean
  exitProgress: number
  startSettled?: boolean
}) {
  if (!present) return null

  return (
    <div className={styles.layer}>
      <Suspense fallback={null}>
        <StableClosingEye exitProgress={exitProgress} startSettled={startSettled} />
      </Suspense>
    </div>
  )
}
