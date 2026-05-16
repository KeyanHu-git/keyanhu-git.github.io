import { useEffect, useState } from 'react'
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
  const [introDone, setIntroDone] = useState(debug)
  const [entered, setEntered] = useState(debug)

  useEffect(() => {
    if (debug) {
      setIntroDone(true)
      setEntered(true)
      return
    }
    const done = () => setIntroDone(true)
    const fallback = window.setTimeout(done, 3600)
    window.addEventListener('keyan:intro-done', done)
    return () => {
      window.clearTimeout(fallback)
      window.removeEventListener('keyan:intro-done', done)
    }
  }, [debug])

  useEffect(() => {
    if (debug || !introDone || entered) return
    const enter = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('a, button, [data-no-advance]')) return
      setEntered(true)
    }
    window.addEventListener('click', enter)
    return () => window.removeEventListener('click', enter)
  }, [debug, introDone, entered])

  useEffect(() => {
    if (debug || !entered) return
    const cleanups = [installPageClick(), installPageWheel()]
    return () => { for (const c of cleanups) c() }
  }, [debug, entered])

  if (debug) {
    return (
      <div className={styles.app} style={{ background: '#000' }}>
        <BackgroundScene />
      </div>
    )
  }

  return (
    <div className={styles.app}>
      <BackgroundScene entered={entered} />
      <div className={`${styles.chrome} ${entered ? styles.chromeReady : styles.chromeIntro}`}>
        <PageStage />
        <TOC />
      </div>
    </div>
  )
}
