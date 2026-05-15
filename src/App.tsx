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
function isButterflyDebug(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if ((window as unknown as { __BUTTERFLY_DEBUG?: unknown }).__BUTTERFLY_DEBUG) return true
    return new URLSearchParams(window.location.search).get('debug') === 'butterfly'
  } catch { return false }
}

export default function App() {
  const debug = isButterflyDebug()
  useEffect(() => {
    if (debug) return
    const cleanups = [installPageClick(), installPageWheel()]
    return () => { for (const c of cleanups) c() }
  }, [debug])

  if (debug) {
    return (
      <div className={styles.app} style={{ background: '#000' }}>
        <BackgroundScene />
      </div>
    )
  }

  return (
    <div className={styles.app}>
      <BackgroundScene />
      <PageStage />
      <TOC />
    </div>
  )
}
