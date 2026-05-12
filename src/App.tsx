import { useEffect } from 'react'
import BackgroundScene from './components/BackgroundScene'
import PageStage from './components/PageStage'
import TOC from './components/TOC'
import { installPageClick, installPageWheel } from './flow/input'
import styles from './App.module.css'

/**
 * One single page. Particle cloud is the entire visual medium; HTML on
 * top provides the small subtitle / meta / links. Navigation never
 * scrolls — it triggers a flow-matching transition of the particle
 * field. TOC entries, page clicks, and wheel events all funnel into
 * the same page controller (see flow/input.ts).
 */
export default function App() {
  useEffect(() => {
    const cleanups = [installPageClick(), installPageWheel()]
    return () => { for (const c of cleanups) c() }
  }, [])

  return (
    <div className={styles.app}>
      <BackgroundScene />
      <PageStage />
      <TOC />
    </div>
  )
}
